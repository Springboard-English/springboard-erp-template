# Features

How the template's features behave and why they were built that way. The
working rules are in `AGENTS.md`; releasing is in `docs/releasing.md`.

## A refresh ends the session only when Hydra refuses it

`refreshSession` drops the session (`endSession`) only on a `400` or `401` from
Hydra's token endpoint: the refresh token is expired, revoked or already used.
No answer at all, a timeout, a `5xx` or a `429` says nothing about the token,
which lives for days, so every token is kept and the refresh retried after 5 s,
15 s, 60 s, then every 5 minutes, and at once when the network comes back or the
tab is shown again. `fetchWithRefresh` fails that one request and fires no
`AUTH_SESSION_EXPIRED_EVENT` while the session is kept. Before this, a laptop
waking offline signed its user out, without the id_token a sign-out needs to
return them to the app.

## Re-skinning a primitive (`configureUIPreset`, since 2.0.0)

**Do not fork a primitive to restyle it.** Every fork in this suite drifted, and
each one lost a fix rather than gaining one: Leap's forked `Input` had dropped
the 16px mobile rule (so every field zoomed on iOS) and its forked `Dialog` had
dropped `max-h-[calc(100vh-1rem)]` (so a tall dialog overflowed with no way to
reach the buttons). Both came back for free on adopting the shared versions.

Register a `UIPreset` at boot instead, next to `configureApi`:

```ts
configureApi({ baseUrl: API_CONFIG.baseURL });
configureUIPreset(LEAP_UI_PRESET);
```

It is module config, not a provider, because a preset is decided once and never
changes — nothing needs to re-render when it is set, and the primitives stay
plain functions of their props. Contrast `AppTheme`, which *is* a provider
because a user toggles colour mode at runtime and subscribers must re-render.

A slot is a class string, or a function when classes vary by variant/size. The
primitive merges three layers in order — **built-in variant classes → preset →
the caller's `className`** — and because `cn` is tailwind-merge, each later
layer wins only on the utilities it actually conflicts with (`rounded-full`
replaces `rounded-md`; `ease-bounce` just composes). The component's API is
untouched: same props, same refs, same `asChild`, no wrapper.

Slots today: `button`, `input`, `textarea`, `card`, `dialogContent`,
`sheetContent` (receives the open edge as `variant`), `tableHead`, `tableRow`.
Add a slot rather than a fork when a new one is needed. With no preset
registered, `uiPresetClass` returns `undefined` and `cn` drops it, so apps
without one are unaffected.

Put **only** what differs in a preset. `leap.springboard.vn/src/theme/ui-preset.ts`
is the worked example, including a note on what it deliberately omits and why.

## Mobile (the contract, since 2.0.0)

Every app in the suite is one shell and one set of primitives. These are the
rules that keep it that way; a per-app copy of any of them is the bug.

- **The breakpoint is `md` (768px).** That is the line the shell already uses —
  the sidebar is `md:block`, the header is `md:flex`, the bottom bar is
  `md:hidden`. Do not introduce a second one. `useIsMobile()` is its JS
  complement (`max-width: 767px`) and agrees with it by construction.
- **The collapsed rail pops out on mouse hover.** Resting a mouse on it for
  150ms overlays the full menu on the page, and leaving folds it back. Touch and
  pen pointers never trigger it. `sidebarContent` and the account panel
  receive the effective state, so they draw expanded while it is out; nothing
  in an app needs to change.
- **`collapsible={false}` keeps the sidebar open.** No fold button, no
  pop-out, and a fold saved on an earlier visit is ignored (but kept). For an
  app whose readers lose a folded menu, as the practice app.
- **Every sidebar row is two columns, and the template draws them.** A fixed
  3rem icon column and a text column, with the same `px-4` collapsed and
  expanded, so no icon moves when the rail collapses, expands or pops out; the
  rail's width clips the text and it fades. Apps pass values only: nav items
  with an icon *component* (`icon: Users`, sized by the shell), `brand` as
  `{ mark?, title?, subtitle? }`, and `account.actions` as
  `{ id, label, icon, onClick }` rows. A tour anchor or test id goes in
  `dataAttributes`, which lands on the tab in the side nav, bottom bar and
  sheet. Restyle through `classNames` (`navIndicator`, `navItemActive`, `nav`,
  `sidebar`), never by passing markup.
- **Prefer CSS to JS for showing and hiding.** `md:hidden` / `hidden md:block`
  need no JS and do not flash on first paint. Reach for `useIsMobile()` only
  when the decision is which component to *mount*, or when a layout mode has to
  be suppressed outright (see `DetailLayout`'s floating panel).
- **Two control heights, and the scale enforces them — you do not.** Every
  control is 44px on a phone or any touch screen (iPads included, through
  `pointer-coarse`) and 36px on a desktop with a mouse (`md:pointer-fine:`).
  Every `Button` size shares those heights; `sm` and `xs` change only padding and
  type, and `lg` is the one taller rung. `Input`, `SearchableSelect`,
  `TagFilter` and `TagInput` match. **Never patch a height at a call site.**
- **The floor is a minimum, so nothing can undercut it.** `Button` carries
  `buttonTarget` (`min-h-11 min-w-11 md:pointer-fine:min-h-9 md:pointer-fine:min-w-9`);
  a caller's `h-8` or a preset's `h-9` cannot shrink it, because `min-height`
  beats `height`. The only way under it is an explicit `min-h-0 min-w-0`, kept
  for inline icons and text links inside a sentence, which take
  `touchHitArea` instead.
- **Plain `<button>`s use the exported helpers** from `lib/touchTarget.ts`:
  `buttonTarget` for anything drawn as a button (pill, segmented toggle, pager
  arrow), `touchTargetHeight` for full-width rows and menu items (44px on touch
  only), `fieldHeight` for a field-like trigger, and `touchHitArea` for a small
  icon that must keep its look (an invisible tap area of at least 44px on touch;
  the element must be `relative` or `absolute` and not use `after:`).
- **16px is the minimum font size for a text input.** `Input`/`Textarea` are
  `text-base md:text-sm` for exactly this reason: iOS Safari auto-zooms any
  focused field under 16px, and the zoom is hard to escape inside a scroll-locked
  layout. Never override the mobile step down.
- **Every table row is one height** (`SimpleDataTable`, since 6.7.1): 56px on
  touch and 48px with a mouse, room for a button either way, so a row with a
  control and a row of plain text line up. A cell with two lines still grows.
- **A table needs a card fallback.** Pair `SimpleDataTable`
  (`hidden md:block`) with `MobileCardList` (`md:hidden`). A table left to
  scroll horizontally is usable but poor; a table inside a *detail tab* is the
  case most often missed.
- **Nothing fixed to the bottom without a safe-area inset.** Use
  `env(safe-area-inset-bottom)`, as `MobileBottomBar` and the mobile FAB do, or
  the control lands under the iOS home indicator. Every `index.html` carries
  `viewport-fit=cover`, which is what makes `env()` resolve at all — do not drop
  it.
- **Use `dvh`, not `vh`.** `100vh` overflows behind mobile browser chrome.
- **The account panel and anything in `headerContent` are desktop-only.**
  Both are gated above `md`. `DashboardLayout` surfaces them in `MobileMenuSheet`
  by default, and `mobileMenu` replaces that body — an app that overrides it owns
  putting account and sign-out somewhere reachable.
- **Nav items flagged `hideOnMobile` are not hidden, they are moved.** They drop
  off the bottom bar and appear in the menu sheet's overflow grid.
- **Transient status goes through `GlobalStatusProvider`, not a second toast
  library.** `useGlobalStatus()` to set it, `GlobalStatusQueryBridge` to feed
  TanStack Query errors in. `DashboardLayout` renders it below `md` itself,
  because apps put it in the desktop-only header and it was invisible on a
  phone. Use `useGlobalStatusOptional()` in chrome that must render with or
  without a provider. `StatusBanner` is a different thing — an in-flow banner
  for a form or a page, not app-wide feedback.
- **A list page's toolbar folds itself on a phone.** Use the template's pieces
  and the row needs no `md:` branches of its own: `AdvancedFiltersPanel` is a
  popover on desktop and a full-screen dialog below `md`; `ExportCsvButton` is a
  button on desktop and a "⋯" `MoreActionsMenu` below `md` (a page with its own
  export puts that in a `MoreActionsMenu` with `md:hidden` itself). The
  toolbar grid on a phone is `grid-cols-[minmax(0,1fr)_auto_auto]`: search, Filters, "⋯".
- **Every page pulls to refresh, with nothing to wire.** `DashboardLayout`
  owns the gesture: a pull down from the top of any page, on any touch screen,
  refetches every active TanStack query, which is whatever that page has on
  screen. A page with data outside the query cache registers its own handler
  with `usePullToRefresh`. `pullToRefresh={false}` on the layout turns it off.
  A pull that starts inside a dialog, sheet or popover, or below the top of a
  scrolled area, is left alone.
- **Back puts the page where it was left.** `DashboardLayout` keeps its
  scroll position per history entry (per tab, in sessionStorage, so a reload or
  a trip off-site keeps it). A new path opens at the top; Back or Forward
  restores the entry's position, retrying briefly while rows render and giving
  up once the reader scrolls. A query-string change leaves the scroll alone.
- **One Refresh, in the layout.** On desktop, `DashboardLayout` draws a Refresh
  icon in its header that runs the same refresh as the pull (`usePageRefresh`).
  Pages don't draw their own; `RefreshButton` is deprecated.

## The pending-changes pill (`PendingChangesBar`)

A compact pill at the bottom right: "N changes", Review (when `pendingItems`
are given), Discard and Save. It is only as wide as its contents, so the page
beside it stays clickable, and Review opens a card above it.

- **Nothing is padded while it is hidden.** While it shows,
  `useScrollClearance` gives each scroll container around the focused field a
  `scroll-padding-bottom` equal to how much the pill covers it (the page itself
  on a phone, a `fill` table's body on desktop). The browser then scrolls a
  focused field, and the caret of a growing textarea, to sit above the pill.
  Inline values are restored when it hides.
- **On a phone Review and Discard are icons** with screen-reader labels; Save,
  or the first action, keeps its label. Keep `saveLabel` short ("Save").

## Pending actions on the bar (`PendingChangesBar`, since 4.30.0)

The bar that holds unsaved edits also holds *pending actions*: rows a user
ticked and has not yet acted on (send a message to these parents, delete these
rows). One bar, so a page never shows two floating strips.

- **Edit pages are unchanged.** Without `actions` the bar is Review, Cancel and
  Save as before. `saveConfirm` puts a dialog in front of Save, and `onSave`
  then receives the prepared value.
- **`actions` replaces Save.** `onCancel` stays the secondary button (label it
  "Clear" with `cancelLabel`); `countLabel` replaces "N unsaved changes" ("3
  assessments selected"). `pendingItems` still drives the Review list.
- **Each action may carry a `confirm`.** `prepare` runs every time the dialog
  opens (a dry run, a recipient count, blockers from the server) with a
  loading line, and a throw shows its message with Try again. `description`
  and `confirmLabel` can be functions of the prepared value, `canConfirm`
  blocks the button, and `onRun` receives the value. The dialog stays open
  and refuses to close while `onRun` runs, closes when it resolves, and shows
  the error and stays open when it throws. An action without `confirm` runs on
  click with a spinner in its button.
- **Write actions with `definePendingBarAction`.** It infers the prepared type
  from `prepare`, so each action is checked on its own and a list can mix them.
- **The phone bar stays on one line.** In actions mode, Review and Clear drop
  to icons below `md`, the first non-`overflow` action keeps its label, and
  every other action moves to the "⋯" menu (`DetailActionsMenu`, destructive
  ones last under a divider). `overflow: true` puts an action there on desktop
  too.

## One bar per window (`PendingChangesProvider`)

When several forms on one screen can hold unsaved work, each registers with
the provider instead of drawing its own bar, and `GlobalPendingChangesBar`
(rendered once, inside the provider) draws the merged one.

- **Register per form with `usePendingChangesSource(source)`.** Each call is
  its own entry, so two forms in one section never collide; `section` only
  groups Review rows and adds to `sectionPendingCounts[section]`. Call it every
  render with the current state, or null; a source with no `items` is dropped.
  Callbacks are read from the latest render.
- **Save saves all.** Every source with edits saves in registration order, one
  after another. A `save` reports its own failure; a throw is caught and that
  form's rows stay on the bar. Cancel discards every form. `saveAll()` and
  `discardAll()` are on `usePendingChanges()` too.
- **`blocked` is a message, not a flag.** Save stays enabled; a press shows the
  first source's `blocked` in the bar and saves nothing, while Cancel still
  works. `PendingChangesBar` takes `blocked` directly as well.
- **Selection actions mode.** A source with `actions` (ticked rows) shows its
  buttons, `countLabel` and "Clear Selection" only while no source has edits.
  Keep ticks disabled while the page has edits.
- A lone source's `saveLabel`/`cancelLabel`/`keyLabel`/`valueLabel` beat the
  bar's props. `useDetailEditor` returns `pendingSource` to register directly.
- **`registerSection` still works** and keeps its per-section keys: one
  registration per name, the last one wins. Its sections join the merged bar;
  `globalPending*` and `activeSection*` still count sections only.

## Editing a record (`useDetailEditor`)

A detail view's inline edits go through `useDetailEditor({ query, toForm,
buildPatch, patch })`, not hand-kept form, original and conflict state.

- **`toForm`** seeds the form from `query.data`; **`buildPatch(form, original)`**
  returns only the changed fields; **`patch(body, record)`** sends them with
  `edited_at` from the record the form was seeded from.
- **Spread `pendingBarProps` onto `PendingChangesBar`** and
  `outdatedDialogProps` onto `OutdatedDataDialog`. A section's badge is
  `pendingCount`; `isFieldPending(field)` tints an input.
- **A refetch never wipes typing**: it re-seeds only a clean form. A dirty
  form keeps its record, so its save meets the conflict and the dialog offers
  Refresh, which re-seeds from the server.
- `submit(body)` sends a status move or similar with the same lock and dialog.
  A dialog saves with its own button and never stages onto the bar.

## A record's Details in cards (`ResourceLayout`, since 6.8.0)

A record's Details section groups its fields into titled cards, as the LMS
class page does: `ResourceLayout` takes a `primary` column (two thirds: the
record's own editable fields, one `ResourceCard` per category) and a
`secondary` column (one third: status, ownership, tags, and a Summary card of
`SummaryRow`s that open the section behind each figure). Inside a card,
`FormLayout` stacks `ResourceField`s (since 6.8.2; 6.8.0 named it `FormField`,
which hid the form schema's `FormField` type) and `FormLayoutGroup` puts short fields side
by side. Card titles are Title Case and name the category; cards never nest.
Narrow containers and phones stack the side column under the main one.

## Pages fill the window (`PageFrame`, the `DetailView` frame)

On desktop every routed view fills the window and the page never scrolls;
inner regions do. No view writes a `100dvh` calc.

- **`DashboardLayout` publishes its pads** as `--page-pad-top` and
  `--page-pad-bottom` on the content column: 3rem and 1.25rem on desktop in
  every nav mode; on a phone 1rem and 5rem plus the safe-area inset (3.5rem and
  1.25rem plus the inset in menu and header mode, which have no bottom bar).
- **A list page is `<PageFrame>`** (`variant="list"`, the default): the
  window's height less both pads, so every list's table ends at the same
  bottom edge. Put the `PageHeader` first and give the table `fill`.
- **A record page is `DetailView`**, which renders in the detail frame by
  default: the window's height less the top pad, with the bottom pad pulled
  back in, since its section pane pads its own foot. `className` adds to the
  frame. `frame="list"` is the list frame, for a list drawn as a background
  `DetailView`; `frame={false}` draws none (a `DetailView` in a tab or dialog),
  and `className` then replaces the plain default. `DetailPendingView` takes
  the same `frame` and `scroll`.
- **`scroll="content"`** (on `PageFrame`, `DetailView` and
  `DetailPendingView`) lets the frame itself scroll, for a page that cannot be
  split into filling regions. The window still doesn't. `contentScrollable`
  implies it, and also makes `DetailTabbedSection` content scroll.
- **`pageFrameClassName({ variant, scroll })`** returns the same classes for
  a shell that draws its own element.
- Phones are unaffected: the frame is `md:` only, and a phone page scrolls.

## Shared app helpers

Generic pieces every app used to copy. An app's own endpoints, routes and
types stay in the app.

- **Envelope**: `getArrayPayload(data, legacyKey?)`, `getObjectPayload`,
  `getSingleObjectPayload` (`objects[0]`), `getNumericValue` and
  `parseCursorPage(data, legacyKey?)` read `{ attributes, objects }`. None of
  them unwraps a `{ data }` wrapper; no v2 route answers one.
- **Option lookups**: `createApiPageFetcher(url, read, { legacyKey })` is one
  cursor-paged GET per search. Pass it with `readInlineOption` and
  `inlineSelectOption` to `toLoadOptions` for a `SearchableSelect`, or call
  it with `""` for `fetchEveryPage`.
- **Scopes**: `getUserScopes` reads the user's space-separated `roles`.
  `hasScopedUserPermission`, `hasPatchUserPermission`, `hasFieldScope`,
  `hasPatchFieldScope`, `getMissingPatchFieldScopes` and
  `assertCanPatchPayload` check patch scopes.
- **Errors**: `errorMessage(err, fallback)` is an `ApiError`'s detail, else
  any error's message, else the fallback.
- **Search**: `usePersistentSearch(scope, { onSearch })` is a list's search
  draft and applied search, persisted like its filters; `DEFAULT_PAGE_SIZES`
  is the size picker's `[10, 25, 50, 100]`.
- **Return links**: `withReturnUrl(path, returnUrl)`, `readReturnUrl(search)`
  and `getDetailClosePath(search, fallbackPath)` sit beside
  `getDetailReturnLocation`.
- **Boot**: `resolveApiBaseUrl(import.meta.env)` is `VITE_BASE_URL`, else the
  dev API under a dev server, else production. `clearCachesOnReload(queryClient)`
  drops the tab cache, the query cache and Cache Storage on a reload.

## Record sections (`DetailSectionShell`, since 6.5.0)

A detail view with several sections wraps its content in `DetailSectionShell`
instead of `DetailTabbedSection`. Each `DetailSectionItem` has a `value`,
`label`, `icon`, optional `group` (an id from `groups`), `count` and
`pendingCount`.

- **Wide containers get a grouped sidebar**, a symbol per row, headed by the
  `groups` labels in their given order; sections with no group lead,
  unheaded. Width comes from the container, so the floating panel takes the
  narrow form.
- **Narrow containers get one segmented bar.** Segments size to their labels
  and never truncate; the bar scrolls sideways and keeps the open section in
  view.
- **`pinnedEnd` keeps a section always visible**: at the sidebar's foot while
  the groups scroll above it, and at the bar's right end while the rest slide
  under it. A record's Details is the pinned section, so it stays reachable
  but reads as lower priority. The default section is the first unpinned one,
  usually Overview; the shell doesn't choose it.
- **Unsaved edits show as a numbered badge** (`pendingCount`), never as
  colour alone.
- **While the record loads**, pass the same `items`, `groups` and `label` to
  `DetailPendingView` as `sections`, so the navigation doesn't jump when the
  record arrives.
- **Content runs to the window's foot** (since 6.6.0). The content pane is a
  column on desktop. Wrap a section's content in
  `flex min-h-0 flex-1 flex-col gap-4` and give its last card `fill`
  (`SimpleDataTable`, `DetailFieldsTable`, `DetailCard`). That card grows to
  the bottom and scrolls inside; cards above it keep their height. The sidebar
  doesn't stretch.
- **The pending-changes pill floats; fields scroll clear of it.** Pages are
  not padded for it. While it shows, the scrollers around the focused field get
  `scroll-padding-bottom` (see the pill section).
- **A section's controls sit in the header** (since 6.9.0). Wrap the open
  section's view select, Create, Filters and similar in
  `DetailHeaderActions`. On desktop they render in `DetailHeader` ahead of
  Floating View and "⋯"; on a phone, or with no `DetailHeader`, they render
  where they are written, as a right-aligned row. A whole
  `AdvancedFiltersPanel` moves with its toggle. `useDetailHeaderSlotActive()`
  says whether they were lifted, so a section can drop a toolbar row left
  holding only a count.

## Page header buttons (`PageActionBar`, since 6.1.5)

A page's buttons go in a `PageActionBar` passed as `PageHeader` or
`DetailHeader` `actions`, after any search or filter controls, as a list of
`PageAction`s (`id`, `label`, `icon`, `onSelect` or a `to` route with optional
router `state`, `variant`, `disabled`, and `data-*` attributes such as a tour
anchor in `data`). The bar never wraps.

- **The title comes first.** A header holding a bar gives the title (on a
  phone, the back link) its full width and the bar the rest, at least room
  for the "⋯".
- **Controls pack to the right.** On a desktop header a bar grows only to the
  width its buttons and `leading` need and never shrinks below its `leading`,
  so with two bars in one header (a record header plus a section's lifted
  controls) the spare room stays between the title and the controls.
- **What does not fit moves into "⋯".** The bar measures a hidden copy of
  every button and watches its own width, so a narrow window, a long title or
  a translated label moves buttons in and out. They go from the end, and a
  `variant: "default"` button only after every other.
- **Some actions are always in "⋯":** `overflow: true`, and every
  `destructive` one, last under a divider. A menu item with a `to` navigates.
- **A list's search and filters go in `leading`.** They never fold and keep
  their own width on a desktop (give the search one, e.g. `md:w-64`); on a
  phone they take the row and every button goes into "⋯". Export is
  `useExportCsvAction`, the same download `ExportCsvButton` runs. A Create
  that `useMobileFAB` also registers is `desktopOnly`.
- **Dialogs open from state.** A dialog that draws its own trigger can't be
  folded; give it `open`/`onOpenChange` and open it from `onSelect`.

## Grouped headers and pinned columns (`SimpleDataTable`, since 4.46.0)

A column's `group` adds a header row: neighbouring columns with the same
`group.id` share one cell, and ungrouped columns span both rows. With groups the
whole header sticks to the top. `stickyLeft` pins a column that many pixels from
the left while the table scrolls sideways; pinned columns before it need a fixed
width to add up to. Both are per column, and a table using neither is unchanged.

## Row groups and filter pills (`SimpleDataTable`, `FilterPills`, since 5.3.0)

`rowGroups` (`key`, `header`, optional `compare`) puts a full-width header row
above each group of body rows. It groups the rows on the current page, so with
server paging a group can carry on to the next page; `compare` orders the
groups, otherwise they come in the order they first appear. `groupTableRows`
is the same split for a caller's own use.

`rowDetail` (since 8.12.0) draws a second row under a row, one cell across
every column, for a note too long for one column, such as a question's
explanation on a student's result. Return null and no row is drawn.

`FilterPills` is a one-line row of pills that sets one filter value. Use it for
a short list of choices under a page's own tabs (a class's homework topics),
where a second tab bar would read as two levels of navigation. It scrolls
sideways on a phone instead of wrapping.

## Row selection (`SimpleDataTable`, `MobileCardList`, since 4.30.0)

Both take the same `selection: RowSelection<T>` (`selected`, `onChange`,
`isSelectable`, `disabled`, `disabledReason`). The caller owns the list; the
components compare rows by `rowKey`, so ticks survive paging, refetches and
the switch between table and cards.

- **Desktop:** a tick column comes first. The header box covers the rows on
  the current page only, and shows a dash when part of it is ticked; ticking
  the page never selects rows that have not been loaded. Rows that fail
  `isSelectable` are greyed out and skipped by the header box. A row click
  still calls `onRowClick`; with no `onRowClick` it toggles the tick.
- **Phone:** `MobileCardList` shows ticks only in select mode, which the
  caller owns (`selectMode`, usually behind a "Select" button). In select mode a
  tap anywhere on a card ticks it instead of opening it, and the tick column is
  44px wide. Out of select mode cards open as before.
- `disabled` greys out every box; `disabledReason` is the tooltip on desktop
  and a line above the cards on a phone.
- The logic is pure and exported (`toggleRowSelection`, `pageSelectionState`,
  `togglePageSelection`, `isRowSelected`), tested in `lib/rowSelection.test.ts`.
- The usual pairing is a selection on the table and cards, and a
  `PendingChangesBar` with `actions` whose `pendingCount` is
  `selection.selected.length` and whose `onCancel` clears it.

## Charts (`src/components/charts/`, since 1.10.0)

`TrendChart`, `FunnelBars`, `CategoryBars`, `DonutChart`, `StatTile` and
`ChartLegend`. Built for erp-hrm's recruitment overview; erp-crm's dashboard
chart is meant to move onto them next (see that repo's `AGENTS.md`).

**Dependency-free SVG and CSS, deliberately.** `vite.config.ts` externalises only
`react`, `react-dom` and `react-router-dom`, so anything added to `dependencies`
is bundled into `dist/index.js` and ships to lms, erp-crm and erp-hrm whether
they render a chart or not. A ~100 KB charting library for a handful of charts in
one tab is not that trade. Keep it that way.

**Colours are literal values in `palette.ts`, not CSS custom properties.** None of
the three consumers imports this package's stylesheet — each keeps its own copy
of the theme CSS — so a `--chart-*` token defined here would simply not exist in
erp-hrm. `useChartPalette()` resolves light/dark by reading the `dark` class and
`data-theme` off `<html>` (what `AppTheme` writes) through a `MutationObserver`,
so it works with or without that provider.

**The palette was validated, not chosen by eye**, against this theme's own card
surfaces — light `#ffffff`, dark `#181b1f`. Two results are load-bearing:

- The **categorical slot order is the colour-vision-safety mechanism.** Reordering
  it breaks adjacent-pair separation. A 7th series folds into "Other"; it never
  gets a generated hue.
- The **outcome stack is accepted → in progress → declined.** Green beside red
  fails outright (ΔE 4.1 deutan). Putting blue between them takes the worst
  adjacent pair to ΔE 23.8 light / 25.7 dark. Anything that reorders those three
  segments silently reintroduces the failure, so `TrendChart`'s `series` prop and
  `FunnelBars`' internal order both assume it.

Three light-mode slots sit below 3:1 against white. That is allowed only because
every component here also prints its values as text — do not add one that draws
bare colour with no labels.

Re-run the validator if you change a hex.

**`ScoreDistributionChart` (since 1.16.0) takes its colour from the caller**, and
is the one chart here that does. Leap consumes it too, and Leap's design system
forbids raw hex in components — so `color` accepts any CSS colour string and Leap
passes `var(--rose-500)`. Two consequences:

- **The fill is set through the `style` prop, never the `fill` attribute.**
  `var()` does not resolve in an SVG presentation attribute, so `fill={color}` —
  which is what `TrendChart` does with its own palette hexes — would render
  nothing for a token-passing consumer. The comment at that line says so; do not
  "simplify" it back.
- **Its bins come from the API**, not from scores binned in the browser. The
  tooltip reports the same percentile the rest of the platform reports, and
  computing it a second time client-side is how two screens end up disagreeing
  about where a student stands. `GET /v2/tests/{id}/summary` and
  `GET /v2/live-sessions/{id}/results` both return the shape it takes.

It follows the "no bare colour" rule the same way the others do: each column
prints its count, and the highlighted-bin variant ships a legend.

## Widget home (`src/components/widgets/`, since 4.10.0)

A phone-style home page: `WidgetBoard` draws the grid, the gallery, edit mode
(remove, resize, drag or menu reorder, stacks) and per-widget error boundaries.
An app passes a `registry` of `WidgetDefinition`s and a `defaults(user)`.

- **The split follows the rule above.** The template owns everything generic,
  including writing the user's own `info` (`patchCurrentUserInfo`). Each
  widget's `render` belongs to the app and fetches its own data — no resource
  call lives here.
- **The layout is stored in `user.info[storageKey]`, not localStorage.**
  `logout()` runs `localStorage.clear()`, and a home should follow the user to
  another device. A user who never customises stores nothing and keeps getting
  the app's current defaults; saving a layout equal to the defaults stores `null`.
- **`editable={false}` locks the board.** No Edit button, and any saved layout
  is ignored, so the user sees the current defaults (e.g. a student home).
- **Order, not coordinates.** The layout is a list packed with
  `grid-flow-row-dense`, so one saved layout fits four columns and two.
- **Fixed rows, snapped heights.** Rows are a fixed 8.5rem, unlimited in
  number. Each frame measures its header and content and spans the whole rows
  they need (`widgetRowSpan`, at least five for L, so side-by-side L cards end level), so edges line up across
  columns and nothing is clipped. A widget keeps itself short by paging.
  A definition's `rows` sets its own box per size (`{ XL: 3 }`); a stack takes
  the most any tab asks for, so every tab shares one height.
- **Navigation sits on the card's bottom edge.** A widget wraps its pager or
  "View all" link in `WidgetFooter`, which portals it into the frame's footer
  slot, so it lines up across widgets however tall the content is.
  `useFitRows` sizes a page to the card: whole rows from the list's first row
  to the content area's bottom, times the list's grid columns, re-measured on
  resize. Use it only at a size with a fixed box (L, or any size the definition
  gives `rows`); without one the card grows with its content, so fitting there
  would just keep whatever fits now.
  `WidgetList` pages its rows with back and next there; widgets never show a
  "+N more" or show-all link (the header's Open arrow goes to the full page).
  Its `pageSize` caps a page at any size, for a widget whose rows should stay
  a glance however large the card.
- **`normaliseLayout` repairs, it does not reject.** Unknown widgets, lost
  scopes and unsupported sizes are dropped or reset one at a time. Never rename
  a widget `id`: it is what users' saved layouts point at.
- **dnd-kit is bundled and lazy.** It loads only in edit mode
  (`WidgetSortableGrid`). It is not `external` because no app shares its context.
- **Consumers must `@source` the whole `dist/` directory.** `dist/index.js` is
  a re-export stub, and the classes live in the chunks next to it.

## Changelog (`src/components/changelog/`, since 1.20.0)

`BuildTag` is the whole feature's front door. Given `changelog` it turns the
commit sha it already printed into a button that opens `ChangelogDialog`; given
`note` it shows a `WhatsNewNote` above itself once. Consumers pass both and
nothing else:

```tsx
<BuildTag commit={__COMMIT_HASH__} hidden={collapsed}
          changelog={CHANGELOG} note={whatsNew} noteStorageKey="springboard:lms:whats-new" />
```

**The history is a build artifact, not an API.** Each app's
`scripts/generate-changelog.mjs` runs `git log` and writes
`src/content/changelog.ts`, which is committed and imported into the bundle. So
the history a user reads is exactly the history of the bundle they are running,
there is nothing to fetch, and it works with the API down. Nothing here calls
the backend, and it must stay that way — the apps have no version number and no
release table to ask.

**Author names are not carried.** The generator emits sha, date and subject
only. Teachers see this panel.

**Kinds are told apart by weight, not hue** — solid primary, outlined primary,
neutral, muted. Consumers do not import this package's stylesheet (each keeps
its own theme copy) and Leap forbids raw colour in components, so a literal
`emerald-500` here would be both off-brand and against that rule. The label
carries the meaning; the colour only ranks it.

**A commit subject with no `type(scope):` prefix is normal**, not a parse
failure — Leap's history is written as plain sentences. `parseCommitSubject`
files those as `improvement`. `chore`/`ci`/`docs`/`deps` are `internal` and the
dialog folds them away behind a toggle.

**The what's-new note is keyed by its own content**, hashed — there is no
version to key it on. Rewriting `whats-new.md` shows it once to everyone;
fixing a typo in it shows it again. It is dismissed by *any* click, does not
take focus when it appears, and stays anchored (via an `sr-only` element) even
when the tag itself is hidden by a collapsed sidebar.

`WhatsNewNote` renders markdown through the guides' `SectionMarkdown`, so it
inherits the same lazy-import boundary — keep it that way, or
`scripts/check-node-safe.mjs` will fail the build.

## The logo (`SitemarkIcon`, `LogoIcon`, `favicon.svg`, since 4.13.0)

This package holds the only copy of the logo the five apps use. An app imports
`SitemarkIcon` (the horizontal badge) or `LogoIcon` (the square lockup) rather
than keeping its own image, so a logo change is one release here and a version
bump everywhere else.

- **The favicon ships as `dist/favicon.svg`** (from `public/`). An app links it
  from its `index.html` as
  `/node_modules/@springboard-english/springboard-erp-template/dist/favicon.svg`.
  Vite copies that file into the build under a hashed name and rewrites the
  link. The package name on its own (`@springboard-english/.../favicon.svg`) is
  left untouched by Vite and 404s in production.
- **The API still keeps its own raster logo** (`assets/logo.jpg` for the PDF
  letterhead, `assets/sitemark.png` for the sign-in page): it is Python and
  cannot read this package. Change them together.
- Emails keep a PNG on the LMS bucket, because email clients do not render SVG.
- `sitemark.svg` lives in `public/`, not `src/assets/`, because the boot screen
  ships it as a file too; `SitemarkIcon` still inlines it.

## The boot screen (`springboardBoot()`, since 4.14.0)

The hop from the accounts site's consent card into an app reads as one scene:
the app's first paint is the same backdrop with the same card in the same
place, and `DashboardLayout` lifts it away as the side nav slides in.

- **An app opts in with one line in `vite.config`:**
  `springboardBoot({ label: "HRM" })` from
  `@springboard-english/springboard-erp-template/vite` (`public/vite-boot.mjs`,
  plain Node, not part of the main entry). It writes `#sb-boot` into
  index.html and links `boot.css` / `boot.js` as hashed files, never inline, so
  a strict CSP needs no exception.
- **Who takes it down:** `DashboardLayout` on mount (animated, once);
  `OidcCallback` holds it while it exchanges the code and drops it on an error;
  `boot.js` fades it ~1.5s after the app renders anything while no one holds it,
  for pages that are neither. `LazyViewFallback` holds it while mounted, so a
  lazy chunk or an auth check that outlasts the failsafe never fades the card
  onto a spinner; give it `fullScreen` where it stands in for a whole page.
  `holdBootScreen` / `dismissBootScreen` are exported for an app page that
  needs the same.
- **No "Signing you in…" text.** Under the boot screen `OidcCallback` renders
  nothing; without one it shows the full-screen `LazyViewFallback`, with
  `pendingLabel` as its screen-reader label.
- **Keep it in step with accounts.springboard.vn**: `boot.css` copies its
  CardShell geometry and the template's colour tokens. Accounts loads the
  boot screen too: `boot.js` sets the guilloche variables its CardShell
  reads, and CardShell takes the screen down as it mounts on the same pixels.
  Measure both cards after changing either: they must sit on the same pixels.

## Per-user builds (`sb-stamp-bootstrap`, `createVariantReconciler`)

Each app's live root `index.html` is a bootstrap, not a build: it reads the
stored `/me`, picks the archived build `info.<app>_variant` names (control
otherwise) and adopts `releases/<sha>/index.html`. The kit lives here; the app
keeps only `bootstrap/variants.json` and a `springboardBootstrap` block in its
package.json (`app`, `name`, optional `failureName`, `base`, `description`,
and `bucket`; see `bin/lib/bootstrap-config.mjs`).

- **`sb-stamp-bootstrap`** fills `bootstrap/index.html` (shipped in the package)
  with the app's names and the release map; `--boot` copies the build's boot
  screen, `--from` re-stamps a live root for a rollback.
- **`sb-rollback [<sha>]`** lists archived releases or re-stamps the live root
  with another control, keeping the variants. Needs gcloud.
- **`sb-generate-changelog`** writes `src/content/changelog.ts` from git or the
  CI's `changelog.raw`, adding to the committed history.
- **`createVariantReconciler(app, { name })`** is the `OidcCallback`
  `onSignedIn` hook: after sign-in it reloads once into the build live `/me`
  wants, and never loops.

## Guided tour (`TourProvider`, `useProductTour`)

`TourProvider` runs an app's product tour on react-joyride. Mount it around
`<Routes>`. The app supplies the role, `getSteps(role, { isMobile })`
(translated `TourStep`s), `infoLoaded`/`seen`, `markSeen(role)` (where the
seen-stamp is stored), `isInWorkspace(role, pathname)` and
`suppressedStorageKey`. `useProductTour()` gives the replay button
`startTour`, and the what's-new note `holdsTheScreen`.

- **react-joyride is lazy.** Only `TourHost` imports it, and only TourHost's
  types are exported, so the library stays out of the main chunk. Never
  export a value from `TourHost.tsx`.
- **The tour never scrolls**: an off-screen element gets a centred step, and
  one that never appears is skipped. After `missesBeforeEnd` misses in a row
  the tour ends and calls `onEndedEarly`.
- **Anchors** are `data-tour` names. `createTourAnchors(map, { liftSelector,
  searchInside })` types the helpers to the app's map. Pass the same options
  as `anchorOptions`.
- A nav step with `needsSidebar` expands a collapsed sidebar through its
  `data-sidebar-toggle` button and folds it back at the end.
- `host` sets the tooltip `labels`, `classNames` and `fixedAnchors` (header
  marks).

## Occasions (since 4.17.0)

20/10 (Women's Day) and 20/11 (Teachers' Day), whole day in ICT, redraw the
backgrounds: `boot.js` swaps the guilloche's message, wave shape and colours
(`data-sb-occasion` on `<html>`, styled in `boot.css`), and `DashboardLayout`
draws `OccasionBackdrop` behind every page (flowers; trees). The dates live in
`utils/occasion.ts` and again in `boot.js`, which runs before the app (and
draws accounts' sign-in backdrop too); change both.
`?sb-occasion=womens-day` previews one.

## Schema forms (`src/components/forms/`, since 4.20.0)

A form described as JSON (`FormSchema`: sections and fields) instead of a
dialog's hand-written state. `useSchemaForm(schema, { initial, lookups })` holds
the values; `SchemaFields` renders sections as grids (one column on a phone);
`SchemaFormDialog` adds tabs from `section.tab`, the caller's `extraTabs`, a ✓
per complete tab and the "Still needed" list, and calls `onSubmit` only when
nothing required is missing.

- **Thirteen field types:** text, longText, number, money, date, datetime,
  month, checkbox, choice, lookup, tags, list, formula. A `list` is a grid of
  rows on desktop and a card per row on a phone, with optional `totals`.
- **A `choice` is buttons or a searchable picker**, never a native select:
  up to four options default to segmented buttons, `display: "select"` (or
  more options) uses `SearchableSelect`, and an optional one lists its
  `placeholder` as the entry that clears it. `multiple: true` makes it a
  `MultiSelect` whose value is the picked values in option order; with
  `display: "tags"` each pick shows as a removable chip inside the picker, in
  its option's `tone`, instead of "n selected".
- **Formulas and `showIf` are expressions** (`expression.ts`), parsed here and
  never `eval`ed, so a schema stored on a row stays data: arithmetic,
  comparisons, `if`, `sum(list.column)`, `round`, `min`, `max`, `words`
  (Vietnamese amount in words). Formulas re-run until nothing changes, so
  order in the schema does not matter.
- **`lookup` sources come from the app** (`lookups={{ employee: { load, get } }}`):
  the package stays domain-free. `fills` copies keys of the record `get` returns
  into other fields.
- **`output("typed")`** keeps numbers for an API body; **`output("print")`**
  formats them as a printed document shows them (`1.200.000`).
- `parseFormSchema` reads untrusted JSON (a row's `info.form`), dropping what it
  does not understand; `inferJinjaSchema` reads a form off a Jinja page's names.
- `FormTableDialog` is unchanged; dialogs move over one at a time.

## Form dialogs (`BaseFormDialog`, `FormTableDialog`)

- **`size`**: `wide` (the default, 80vw) suits a dialog holding a table;
  `form` caps it at 55rem so a dialog of plain fields doesn't stretch a Points
  box across the screen.
- **`submitOptions`** turns the submit button into a split button: the main
  label stays the common action and the chevron's menu holds the others (say
  Post, with Schedule and Save Draft in the menu), so one choice doesn't need
  its own tab.
- **`aside`** adds a side column on the right, like Classroom's settings
  column: the body (the form table) on the left, `aside` on the right, split
  by a handle that drags or takes the arrow keys (`ResizableColumns`, 240px up
  to half the row). Each column scrolls on its own, the dialog takes the wide
  width and a fixed height, and `asideStorageKey` remembers the width. Use
  `FormStackField` (label above) for fields in the narrow column. On a phone the
  columns stack, main first.
- On a phone the footer stacks bottom-up; the footer note and the
  disabled-submit reason sit above the buttons, not under them.

## Question builder (`src/components/question-builder/`)

- A `radio-group` question lists one option per row. `layout: "horizontal"`
  spreads them across one wrapping row instead, first option at the left edge
  and last at the right, for a short scale such as 1 to 5.

## Push notifications (`PushNotificationsToggle`, since 4.9.0)

`<PushNotificationsToggle app="lms" serviceWorkerUrl="/sw.js" />` in an app's
account panel turns Web Push on for that browser. The API decides what is sent
(the `web_push` channel in `springboard_cloud-api`); this package only
registers, removes and tests the device (`api_calls/pushNotifications.ts`,
`hooks/usePushNotifications.ts`).

- **It renders nothing where push cannot be offered**: a server without VAPID
  keys (the routes answer 503) or a browser with no Push API that installing
  would not fix. On an iPhone or iPad in Safari it shows the two Add to Home
  Screen steps instead, because iOS only exposes the Push API to a Home Screen
  app. Mount it unconditionally.
- **The service worker ships as `dist/push-sw.js`** (from `public/`, exported as
  `@springboard-english/springboard-erp-template/push-sw.js`). Each app copies
  it into its build output as `sw.js` and serves it `Cache-Control: no-cache` —
  never with the immutable header its hashed assets get, or a worker can never
  be updated.
- **The worker has no `fetch` handler and caches nothing**, on purpose: each
  app's release is its `index.html`, and a worker that cached it would keep
  serving an old release after a deploy or a rollback. Do not add one.
- Its notification icon is `icons/icon-192.png` relative to the worker's scope,
  so each app ships that file beside its manifest.
- **On mount the hook re-registers an existing subscription.** Registration is
  idempotent on the endpoint, and re-sending repairs a server row lost after a
  410 and moves a shared device to whoever is signed in now.
- **A notice's `link`** (for example a filed report's ticket page) shows as an
  "Open" link in a new tab in `NotificationBell`, `NotificationCenter`,
  `UrgentNotificationBanner` and `ImmediateNotificationDialog`
  (`NotificationLink`). Only an absolute http(s) URL renders
  (`safeNotificationLink`); the fetcher drops anything else.

## Notification centre (`NotificationBell`, since 5.4.0)

- **It lists the five newest active notices, read ones included** (`recent` on
  `useNotifications()`). Unread titles are bold and carry a "Mark as read"
  tick; reading a notice keeps it listed. "Mark all as read" covers every
  unread notice, not only the five shown. The view-all page has the rest.
- **The banner and dialog still take only unread notices** (`urgent`,
  `immediate`). Dismissing one marks it read and leaves it in the centre.
- **Informative notices are marked read when the centre closes**, so they stay
  bold while the reader is looking at them.
- **In the phone menu it is a full-width "Notifications" row** that opens
  `viewAllPath` (the menu sheet closes when the page changes); without a
  `viewAllPath` the row is left out. On desktop it is the header icon with a
  dropdown. A phone gets new notices as toasts, so it has no inline list. Put it
  in `mobileMenu` on its own, not in a row beside other controls.
- **It updates live under a `LiveEventsProvider`.** The provider hears
  `notification:<sub>` (the API sends `new` when a notice lands and `read`
  when one is read in another tab or app) and refetches on it and on every
  reconnect. Without the stream it fetches at sign-in and on `refetch` only.
  A notice whose window opens later shows when it opens: a timer wakes at the
  next `start_time` or `end_time`.
- **A notice that arrives while the app is open shows as a toast**, top right
  under the header (full width on a phone): its title, text and link, for 8
  seconds unless hovered. Immediate notices open their dialog instead.
  Closing a toast only hides it; the notice stays unread in the centre.
  `<NotificationProvider toasts={false}>` turns them off.
- **The phone menu draws the Language switch itself** (under Appearance, when
  the app has more than one locale), so `LocaleSelect` belongs in the desktop
  header only.

## Managing notices (`api_calls/managementNotifications.ts`)

- **Helpers only.** The types, calls and pure helpers behind the staff-side
  notification pages: `managementNotificationsPage` / `fetchAllManagementNotifications`,
  `createNotification` (`POST /v2/notifications`), `patchNotification`,
  `deleteNotification`, `notificationReadersPage`, plus `toNotificationRow`,
  `deriveManagementNotification`, `changedNotificationFields` and
  `buildNotificationPatch`. The table, detail view and send dialog stay in each
  app (LMS, HRM), however alike they are.
- **Each app builds its own `NotificationPostRequest`.** The audience and
  channel rules differ (LMS sends in-app to a class with `recipients: "all"`;
  HRM narrows a centre notice to `account_type: "employee"` and reads the
  channel catalogue), so the request builder is the app's.
- **A notice rebuilt from its readers has no `edited_at`**, so the detail view
  must ask for it to be opened from the list before a PATCH.

## Live status (`LiveEventsProvider`, `useLiveTopic`, `useLiveEvent`, since 6.18.0)

- **Mount `LiveEventsProvider` once, inside the `QueryClientProvider`.** It
  keeps one connection per tab for every topic on screen: Firestore, or the
  API's `GET /v2/events` stream.
- **The API picks which,** in `GET /v2/live-channels`, asked again about every
  quarter of an hour, so either can be switched on without a release. An API
  without that route gets the stream. The Firestore SDK (about 220 KB gzipped
  before the app's own build) loads only when it is used, after the screen.
- **On Firestore there is no sign-in.** The API gives one secret address per
  topic the user may hear. The old addresses stay open until the new ones
  answer, an older version never replaces a newer one, and a cached answer
  counts as not live.
- **A topic with no address is asked for again after 1, 3 and 10 s,** because a
  student who has just joined a room may ask before their access is written. The
  screen counts as not live until then and gets a `resync` with the address.
- **While not live, every screen gets a `resync` every 45 to 75 s,** so one on a
  network that blocks the connection still catches up.
- **A screen calls `useLiveTopic("<kind>:<key>", [queryKey])`** (or a list of
  topics, as a table of open rows does) and gets its
  queries invalidated when the API says that row moved. Kinds today:
  `submission`, `class`, `assessment`, `esign_document`, `live_session`, `user`,
  `test_set_order`, `recording`, `notification`. Pass `null` when
  nothing on screen can still change, so the stream closes.
- **It returns whether the stream is live.** Keep the screen's
  `refetchInterval`, slowed while live (`live ? 30_000 : 4_000`), so a missing
  stream never makes a screen worse than polling.
- **Invalidations merge for a second**, so a burst becomes one refetch per
  query. `ready` (each connect) and `resync` refetch every registered query.
- **A tab hidden for a minute drops its stream**; returning reopens it.
- **It uses `fetch`, not `EventSource`,** because the token rides an
  Authorization header. Without the provider the hook is a no-op.
- **`useLiveEvent("<kind>:<key>", onEvent)` hands the screen
  the event itself** instead of refetching: each `status` (with `fields`, the
  changed part of the state, for a kind that sends them, today only
  `live_session`), plus `ready` and `resync`, after which the screen rereads
  what it shows. A `status` with no `fields` means the same. Same stream and
  provider; the latest `onEvent` is called, and one that throws is logged
  without closing the stream.

## Report a problem (`src/components/report/`)

`<DashboardLayout reportProblem={{ app: "erp-hrm", enabled: isEmployee }}>`
adds "Report a problem" to the shell: a ghost icon button in the desktop header
and a full-width button in the phone menu sheet. The sheet draws it itself,
beside Manage account and Log out, so an app that overrides `mobileMenu` keeps
it. There is no floating launcher.

- **The app decides who may report** through `enabled`; the package does not
  gate on role. Leave the prop out, or pass `enabled: false`, for no entry point.
- **The form** is a `SchemaFormDialog`: the fields on Details, screenshots on
  their own tab, which it reopens on after screenshot mode. It files a ticket in one `POST /v2/feedback-tickets` after uploading
  up to five PNG/JPEG screenshots (10 MB each) through `upload-url` and a plain
  `PUT` to the signed URL (`api_calls/feedbackTickets.ts`). Screenshot mode
  hides the dialog behind a capture bar so the reporter can go to the broken
  screen; the capture can be marked up and cropped. The reporter picks no
  priority; the team sets it in triage.
- **The context** appended to the description is `"<app> · <path>"`, read from
  react-router. The Area starts on `defaultCategory`, else `lms` for the LMS
  and `process` elsewhere. A feature request is a report type, not an Area.
- **The queue** (`queue`, optional) names the triage team the ticket goes to:
  app.springboard.vn passes `"practice"`; left out, the API files on
  `platform`. Each queue's access group alone sees and is pushed its tickets.
- **`entryPoints: false`** keeps the flow but draws none of the shell's entry
  points (header icon, phone-menu row, refresh nudge); the app opens it with
  `useReportProblem().open`. app.springboard.vn does this for its floating icon.
- **A shell that is not `DashboardLayout`** mounts `ReportProblemProvider`
  (same config) under its router and places `ReportProblemButton` (header) and
  `ReportProblemMenuButton` (menu); `useReportProblem()?.open()` opens it from
  anything else.
- `modern-screenshot` is loaded by dynamic import on the first capture, so the
  barrel stays importable from Node.
- **The refresh nudge** (`RefreshNudge`, counted in `utils/refreshActivity.ts`)
  invites a report after three refreshes in two minutes in one tab, at most once
  a day per browser, and only where reporting is enabled. A browser reload, the
  header's Refresh and a pull all count. `OidcBoot` records the reload, because
  only the page before the Hydra redirect sees navigation type `reload`.

## Feedback surveys (`/feedback`, since 5.2.0)

An opt-in entry, like `/exercise`: an app that imports nothing from
`@springboard-english/springboard-erp-template/feedback` never bundles it. It
reports moments to Springboard's self-hosted Formbricks (`forms.springboard.vn`,
the fork), and Formbricks decides which survey shows, how often and to whom.

- **Boot:** `configureFeedback({ appUrl, workspaceId, app, isProduction,
  contextKeys, appVersion })` once; `null` or never calling it keeps it off.
  `app` prefixes every action (`leap` → `leap_run_submitted`).
- **Report:** `trackFeedback(moment, { role, ...context })`. The moments and
  the context keys are the app's; the context is keys and enums
  (`scoreBand(points, max)` gives `low`/`mid`/`high`), never names or answers.
  Every key in `contextKeys` is sent on every report, unset ones as `null`.
- **Only a production build fires real actions;** anything else fires
  `dev_<app>_<moment>`, so a dev bundle never opens a real survey.
- **Who answered:** each report fetches a respondent pass
  (`POST /v2/users/me/respondent-pass`) and sends it as the embedded field
  `sb_pass`. A survey that wants named answers declares `sb_pass`; the fork
  verifies it and drops it. `{ identify: false }` skips the pass.
- **Busy screens:** `useFeedbackSuppressed(active)` hides and removes every
  survey while an exam, a tour or a live class is on screen, whatever triggered
  it (a dashboard no-code trigger runs on every route). Guests are never asked
  unless `askGuests`.
- **The SDK loads on the first report**, as a lazy chunk, and every error is
  caught: feedback never breaks the screen that reports it.

## Timeline (`src/components/timeline/`, since 6.3.0)

A dated rail for a student-facing or report page: `Timeline` is the rail,
`TimelineGroup` one heading on it (a day, a week, a stage) and `TimelineEntry`
a row card inside a group.

- **A group says where it sits against today** through `state`: `past` is a
  ticked green dot, `today` a lit primary dot, `upcoming` (the default) an
  outlined one. The host decides the order of groups; the rail does not sort.
  `meta` is a muted note after the label, such as a count.
- **An entry lists what belongs to it.** Its `children` render as rows under
  the entry inside the same card, so a session shows the coursework set in it,
  or a day its events, without a second rail. `onOpen` makes the row a button;
  without it the row is static. `warn` turns the meta line red.
- **One minimum row height** (since 6.7.0): a group's heading and every entry
  row are at least a button's height, 44px on touch and 36px with a mouse, so
  a row can hold a button and one-line rows match. It is a floor, never a cap:
  a long title or meta wraps and grows its row (6.7.2). A host drawing its own
  row on the rail (a week bar) gives it `TIMELINE_ROW`.
- **Domain-free.** The pieces take icons, text and callbacks only. The app
  groups its own rows (by ICT day, by week) and formats its own labels.
- Each piece takes `attributes` for `data-*` hooks, such as a guided tour's
  anchor.

## Live runner (`/exercise`, `src/exercise/live/`)

Leap's student side of a run, moved here so every app that sits a run uses the
same screens: `StudentJoin` (join by code), `ExerciseRunner` (fullscreen
gate, clock, timed parts, recordings, proctoring, answer outbox, review,
hand-in), `AttemptResultView` and the gates and hooks they use. Mount both
inside `LiveStudentProvider`, with `LiveEventsProvider`,
`ExerciseTourAnchorsProvider` and a `sonner` `<Toaster>` above them; `sonner`
is an optional peer for this reason.

- `AttemptResultView` (since 8.13.0) splits the score by skill, by question
  type and by section task, one at a time behind pills, from the result's
  `by_skill`, `by_type` and `by_layout`. A view whose rows are missing is not
  offered. The task view shows only when some section has a task.
- An essay answered in a Doc opens inside the runner, in a near full-screen
  dialog framing Google's editor, on desktop Chrome and Edge
  (`canEmbedDrive`). Phones, tablets, Safari, Firefox and Brave block Google's
  sign-in cookies in a frame, so there it opens in a new tab as before. Both
  carry `authuser=<sign-in email>` so the account the Doc is shared with
  opens. Focus inside the Doc's frame counts as still in the exam for the
  privacy screen and proctoring (`window-focus.ts`).
- `configureLiveRunner({ playBase, homeHref, productName })` at boot: where
  the join screen and runner live (`<playBase>/<code>` and `/run`), where Home
  goes, and the product a sitting names in its tab title and AI notice.
- `ExerciseRunner` takes `joinRun` for a run with no public code: the app's own
  join (a test set's paper route), used for the first open, a reload's re-join,
  Take it again (`{ retake: true }`) and the status checks. `leaveTo` is where
  Exit and a failed re-join go instead of the join screen.
- It calls the API through `configureApi`'s base URL (`./live/api.ts`), and
  keeps Leap's query keys (`participants`, `run-parts`, `current-user`,
  `recordings`), so an app's own invalidations reach its reads.
- Timed parts stay inside the runner's frame. An unopened one is a page of its
  own after the last page loaded (its card, timers and Open Part), or the only
  page when it comes first; an opened one
  shows `PartClock` (preparation, time left, time up) above its questions,
  except on a speaking page, whose recorder counts down itself. While the next
  part is preloading or opening, `PaginationBar`'s `loading` holds Next,
  disabled with a spinner, instead of offering "Review answers".
- Strings are `exercise.live.*`, with Vietnamese in `EXERCISE_VIETNAMESE_MESSAGES`.


## Find-the-error deletions (`ErrorCorrection`, `ErrorHuntSection`)

Some find-the-error mistakes are fixed by removing the marked words, so there
is nothing to type. Both runners show a **Delete** toggle (`Bỏ`) beside the fix
box: on a single sentence it is a button after the box, and on a passage hunt
it is an eraser icon on each row, before the row's clear button. Below `md` a
hunt row wraps: the number, the marked words and the buttons share a line, and
the fix box takes the line under them. Pressing the eraser leaves the active row
where it is.

- **On, the toggle stores an explicit `fix: ""` (`DELETE_FIX`)**, and the box
  shows "Delete these words" instead of the typed text. Off drops the fix.
- **A missing fix is never a delete.** Clearing the typed box drops the `fix`
  field rather than leaving `""`, and a new pick keeps an explicit `""`.
- **`""` is the only delete sign, in a key as in an answer**, as the API's
  `grading.py` rules. A key that lists `""` is a deletion key; `x`, `omit`,
  `Ø` or `bỏ` in a key are plain words to match. A typed `Ø`, "bỏ" or "none"
  never says removed, and a missing fix, or spaces, is a blank answer.
- **`fixAccepted` mirrors the grading.** `isCorrectAnswer` and the result screen
  both use it, so they agree with the API's mark.
- **The editor saves `""` for this field.** In the runner editor's accepted
  answers, "Deleting these words is right" adds or drops `""`, always first. A
  blank row, there or in the page's "Add Another" stack, stays in the editor
  until typed into, so it never reaches the key as a stray `""`; a cleared row
  keeps its place, and a `""` among further answers is kept when another is
  edited. "Add Another" waits for a first answer. Saving drops rows of only
  spaces and keeps `""`. While the toggle is on the fix box is read-only, not
  disabled, so the editor's answer stack still opens on it. The answer-key check accepts `""` and drops rows of only spaces. The
  runner editor's Delete toggle writes `""` first, and a first answer of `""`
  shows as the toggle on. A released key shows `""` as "(delete)".
- The result line for a deletion key reads "Expected: delete these words",
  not the key's `x`.
