import "./index.css";

export {
  configureApi,
  API_CONFIG,
  DEV_API_BASE_URL,
  PRODUCTION_API_BASE_URL,
  resolveApiBaseUrl,
} from "./config/api";
export type { ApiBaseUrlEnv } from "./config/api";
export { clearCachesOnReload, isReloadNavigation } from "./boot/reloadCache";

// Signing in through Ory Hydra — authorization code + PKCE. **There is no
// `SignIn` view**: the API hosts the one login page, as the
// OIDC bridge in front of Hydra, and it is the only thing that ever sees a
// password or a Google credential. An app mounts `OidcBoot` above
// `AuthProvider`, routes `OIDC_CONFIG.callbackRoute` at `OidcCallback`, and
// signs out with `useAuth().logout()`.
export { default as OidcBoot } from "./auth/oidc/OidcBoot";
export type { OidcBootProps } from "./auth/oidc/OidcBoot";
export { default as OidcCallback } from "./auth/oidc/OidcCallback";
export type { OidcCallbackProps } from "./auth/oidc/OidcCallback";
export {
    createVariantReconciler,
    readBootstrapVariant,
    variantHandoffKey,
} from "./auth/oidc/variantReconciler";
export type {
    BootstrapVariant,
    VariantReconciler,
    VariantReconcilerOptions,
} from "./auth/oidc/variantReconciler";
export { dismissBootScreen, holdBootScreen, isBootScreenShowing } from "./boot/bootScreen";
export { configureOidc, OIDC_CONFIG } from "./auth/oidc/config";
export {
  beginSignIn,
  beginSignOut,
  clearAuthRetries,
  completeSignIn,
  endSession,
  hasOidcSession,
  markSigningOut,
  OidcAuthError,
  refreshSession,
  retryAuthorization,
} from "./auth/oidc/client";
export {
  markLogoutToSignInTransition,
  consumeLogoutToSignInTransition,
} from "./auth/transitionStorage";

export { AuthProvider, useAuth } from "./context/AuthContext";
export { I18nProvider, useI18n } from "./context/I18nContext";
export { ENGLISH_MESSAGES, VIETNAMESE_MESSAGES } from "./i18n/messages";
export type { TemplateMessages } from "./context/I18nContext";
export type { TemplateI18nKey } from "./i18n/messages";
export {
  PendingChangesProvider,
  usePendingChanges,
  usePendingChangesSource,
} from "./context/PendingChangesContext";
export type {
  PendingChangesContextValue,
  PendingChangesMode,
  PendingChangesSource,
  PendingSectionRegistration,
  PendingChangeItem as PendingChangesContextItem,
} from "./context/PendingChangesContext";
export { default as AppTheme, useColorMode } from "./theme/AppTheme";
export { default as ColorModeSelect } from "./theme/ColorModeSelect";
export { default as ColorModeIconDropdown } from "./theme/ColorModeIconDropdown";
export { default as LocaleSelect } from "./theme/LocaleSelect";

export { SitemarkIcon, LogoIcon, SpringboardMark } from "./components/CustomIcons";
export { default as EmptyState } from "./components/EmptyState";
export type { EmptyStateProps } from "./components/EmptyState";
export { default as OutdatedDataDialog } from "./components/dialogs/OutdatedDataDialog";
export type { OutdatedDataDialogProps } from "./components/dialogs/OutdatedDataDialog";
// Guided tour. Only TYPES come from TourHost: a value export would pull
// react-joyride into the main chunk, and TourProvider loads it lazily.
export { TourProvider, useProductTour } from "./components/tour/TourProvider";
export type { ProductTour, TourEndContext, TourProviderProps } from "./components/tour/TourProvider";
export type {
    TourHostOptions,
    TourLabels,
    TourTooltipClassNames,
} from "./components/tour/TourHost";
export {
    TOUR_ANCHOR_LIFT_SELECTOR,
    TOUR_SCREEN,
    createTourAnchors,
    isAnchorVisible,
    isRectInViewport,
    pickAnchor,
    tourAnchorSelector,
    tourTarget,
} from "./components/tour/tourAnchor";
export type { TourAnchorCandidate, TourAnchorOptions, TourAnchors } from "./components/tour/tourAnchor";
export {
    clampStepIndex,
    hasSeenTour,
    isScreenStep,
    isTourSuppressed,
    locationKey,
    navigationForStep,
    shouldAutoStartTour,
    stepAfterFailure,
    tourAutoStartSettled,
    tourHoldsTheScreen,
} from "./components/tour/tourSteps";
export type { TourAutoStartInput, TourPlacement, TourStep } from "./components/tour/tourSteps";
export { default as SearchField } from "./components/management/SearchField";
export type { SearchFieldProps } from "./components/management/SearchField";
export { default as PermissionLevelSwitch } from "./components/PermissionLevelSwitch";
export type { PermissionLevelOption, PermissionLevelSwitchProps } from "./components/PermissionLevelSwitch";
export { confirmAction, ConfirmDialogHost } from "./components/dialogs/ConfirmDialog";
export type { ConfirmOptions } from "./components/dialogs/ConfirmDialog";
export { default as LazyViewFallback } from "./components/LazyViewFallback";
export type { LazyViewFallbackProps } from "./components/LazyViewFallback";
export { lazyWithPreload, usePreloadOnIdle } from "./utils/lazyWithPreload";
export type { PreloadableComponent } from "./utils/lazyWithPreload";
export { default as PatchRecordDialog } from "./components/PatchRecordDialog";
export type { PatchFieldType, PatchFieldOption, PatchFieldConfig } from "./components/PatchRecordDialog";
export { default as PendingChangesBar } from "./components/PendingChangesBar";
export { default as GlobalPendingChangesBar } from "./components/GlobalPendingChangesBar";
export type { GlobalPendingChangesBarProps } from "./components/GlobalPendingChangesBar";
export type {
  PendingChangesBarProps,
  PendingChangeItem,
  PendingBarAction,
  AnyPendingBarAction,
  AnyPendingBarConfirm,
} from "./components/PendingChangesBar";
export { definePendingBarAction } from "./components/PendingChangesBar";
export { default as PendingBarConfirmDialog } from "./components/PendingBarConfirmDialog";
export type { PendingBarConfirm, PendingBarConfirmDialogProps } from "./components/PendingBarConfirmDialog";
export { default as StatusBanner } from "./components/StatusBanner";
export { default as BuildTag } from "./components/BuildTag";
export type { BuildTagProps } from "./components/BuildTag";
export { default as AccountPanel, AccountExtras } from "./components/AccountPanel";
export type { AccountConfig, AccountPanelProps } from "./components/AccountPanel";
export { default as ManageAccountLink } from "./components/ManageAccountLink";
export type { ManageAccountLinkProps } from "./components/ManageAccountLink";
export { ACCOUNTS_PROFILE_URL, accountsProfileUrl } from "./config/accounts";
export {
    appUrl,
    configureAppUrls,
    resolveAppUrls,
    PRODUCTION_APP_URLS,
    DEV_APP_URLS,
    APP_URL_ENV_KEYS,
} from "./config/apps";
export type { SpringboardApp, AppUrls, AppUrlEnv } from "./config/apps";
// The changelog. `BuildTag` already wires all of it together — pass it the
// generated commit list and, optionally, a what's-new note — so an app only
// reaches for these directly to render the history somewhere else, or to test
// the parsing without a DOM.
export {
  buildChangelog,
  changelogNoteId,
  countInternalChanges,
  parseCommitSubject,
  parseWhatsNewNote,
  readSeenNoteId,
  toChangelogChange,
  writeSeenNoteId,
} from "./components/changelog/changelog";
export type {
  ChangelogChange,
  ChangelogChangeKind,
  ChangelogCommit,
  ChangelogDay,
} from "./components/changelog/types";
export { default as DashboardLayout } from "./components/layout/DashboardLayout";
export type {
  DashboardBrand,
  DashboardHome,
  DashboardLayoutProps,
  DashboardNavItem,
  DashboardLayoutClassNames,
} from "./components/layout/DashboardLayout";
export type { SidebarAction, SidebarDataAttributes, SidebarIcon } from "./components/layout/SidebarRow";
export { default as PageHeader } from "./components/layout/PageHeader";
export type { PageHeaderProps, PageHeaderBackItem } from "./components/layout/PageHeader";
// A routed view's outer frame: it fills the window on desktop so only inner
// regions scroll. `DetailView` already renders in the detail frame.
export { PageFrame, pageFrameClassName } from "./components/layout/PageFrame";
export type {
  PageFrameOptions,
  PageFrameProps,
  PageFrameScroll,
  PageFrameVariant,
} from "./components/layout/PageFrame";
export { default as PageActionBar } from "./components/layout/PageActionBar";
export type { PageAction } from "./components/layout/PageActionBar";
export { default as AppHeader } from "./components/layout/AppHeader";
export type { AppHeaderProps } from "./components/layout/AppHeader";
export { default as SimpleDataTable, groupTableRows } from "./components/SimpleDataTable";
export type { SimpleDataTableColumn, SimpleDataTableColumnGroup, SimpleDataTableSortOrder, SimpleDataTableProps, SimpleDataTableClassNames, SimpleDataTableRowGroups, SimpleDataTableRowGroup } from "./components/SimpleDataTable";
export { default as MobileCardList, CardField } from "./components/MobileCardList";
export type { MobileCardListProps } from "./components/MobileCardList";
export { default as OpenCard, CARD_SHELL_CLASS, DetailsLink } from "./components/OpenCard";
export type { OpenCardProps, DetailsLinkProps } from "./components/OpenCard";
export { default as DataView, DataViewSwitch } from "./components/DataView";
export type { DataViewDisplay, DataViewGroup, DataViewFetchPage, DataViewProps, DataViewSwitchProps } from "./components/DataView";
export { Timeline, TimelineGroup, TimelineEntry, TIMELINE_ROW } from "./components/timeline/Timeline";
export type { TimelineGroupState, TimelineAttributes } from "./components/timeline/Timeline";
export {
  isRowSelected,
  toggleRowSelection,
  pageSelectionState,
  togglePageSelection,
} from "./lib/rowSelection";
export type { RowSelection, RowSelectionCheckedState, PageSelectionState } from "./lib/rowSelection";
export { default as MobileMenuSheet } from "./components/layout/MobileMenuSheet";
export type { MobileMenuSheetProps } from "./components/layout/MobileMenuSheet";
export { default as useIsMobile, MOBILE_MEDIA_QUERY } from "./hooks/useIsMobile";
// One server-paged list: the desktop table's props, the phone's infinite list,
// and a cursor trail so Next costs one request and reopening a saved page costs
// one rather than re-walking every page before it.
export { useBatchJob } from "./hooks/useBatchJob";
export type {
  BatchItemResult,
  BatchItemStatus,
  BatchJob,
  UseBatchJobOptions,
} from "./hooks/useBatchJob";
export { useDetailEditor } from "./hooks/useDetailEditor";
export type {
    DetailEditor,
    DetailEditorPatchBody,
    DetailEditorPendingBarProps,
    DetailEditorQuery,
    UseDetailEditorOptions,
} from "./hooks/useDetailEditor";
export { default as useServerList } from "./hooks/useServerList";
export type { UseServerListOptions, ServerList } from "./hooks/useServerList";
export { default as useMappedServerList } from "./hooks/useMappedServerList";
export { default as useInfiniteList } from "./hooks/useInfiniteList";
export { useScrollRestoration } from "./hooks/useScrollRestoration";
export type {
  InfiniteList,
  InfiniteListPage,
  UseInfiniteListOptions,
} from "./hooks/useInfiniteList";
export {
  buildGuides,
  GuideIconButton,
  GuideMenuButton,
  GuidesSidebarContent,
  parseGuide,
  UserGuideView,
} from "./components/guides/UserGuide";
export type {
  GuideIconButtonProps,
  GuideMenuButtonProps,
  GuideRecord,
  GuideSection,
  GuidesSidebarContentProps,
  RawGuides,
  UserGuideViewProps,
} from "./components/guides/UserGuide";
export { default as BaseFormDialog } from "./components/dialogs/BaseFormDialog";
export type { FormDialogSize, FormDialogSubmitOption } from "./components/dialogs/BaseFormDialog";
export { default as FormTableDialog, FormStackField, FormTableRow } from "./components/dialogs/FormTableDialog";
export { default as ResizableColumns } from "./components/layout/ResizableColumns";
export type { FormTableDialogTab } from "./components/dialogs/FormTableDialog";
export { default as FormTableSection } from "./components/dialogs/FormTableSection";

// Schema forms: a form described as JSON (stored on a row or declared in code),
// rendered, validated and output by one hook and two components.
export * from "./components/forms/schema";
export { evaluateExpression, checkExpression, ExpressionError } from "./components/forms/expression";
export type { ExprValue, ExprScope } from "./components/forms/expression";
export { formatMoney, parseMoney, parseNumber, vietnameseAmountWords } from "./components/forms/formatting";
export {
    computeFormValues,
    emptyFieldValue,
    emptyListRow,
    initialFormValues,
    isFieldVisible,
    missingFormFields,
    outputFormValues,
} from "./components/forms/schemaValues";
export type { FormOutputMode, MissingField } from "./components/forms/schemaValues";
export { inferJinjaSchema } from "./components/forms/jinjaSchema";
export { useSchemaForm } from "./components/forms/useSchemaForm";
export type { FormLookupSource, FormLookups, SchemaForm, UseSchemaFormOptions } from "./components/forms/useSchemaForm";
export { SchemaFields } from "./components/forms/SchemaFields";
export type { SchemaFieldsProps } from "./components/forms/SchemaFields";
export { SchemaFormDialog } from "./components/forms/SchemaFormDialog";
export type { SchemaFormDialogProps, SchemaFormTab } from "./components/forms/SchemaFormDialog";
export { default as QuestionBuilder } from "./components/question-builder/QuestionBuilder";
export type { QuestionBuilderProps } from "./components/question-builder/QuestionBuilder";
export { default as QuestionList } from "./components/question-builder/QuestionList";
export type {
  QuestionBuilderOption,
  QuestionBuilderQuestion,
  QuestionBuilderSectionNavItem,
  QuestionBuilderSection,
  QuestionBuilderInputQuestion,
  QuestionBuilderTextareaQuestion,
  QuestionBuilderSelectQuestion,
  QuestionBuilderReadonlyQuestion,
  QuestionBuilderRadioGroupQuestion,
  QuestionBuilderCheckboxGroupQuestion,
  QuestionBuilderCustomQuestion,
} from "./components/question-builder/types";
export {
  DetailView,
  DetailHeader,
  DetailHeaderActions,
  useDetailHeaderSlotActive,
  DetailBreadcrumbs,
  DetailChip,
  DetailMetaItem,
  DetailActionsMenu,
  DetailSummaryGrid,
  DetailSummaryItem,
  DetailCard,
  DetailTextBlock,
  DetailFieldsTable,
  type DetailFieldsTableRow,
  DetailClassHeaderLabel,
  DetailTabs,
  DetailTabbedSection,
  DetailPendingView,
  DetailPulse,
  BackgroundDetailViewContext,
} from "./components/layout/DetailLayout";
export type {
  DetailTabsClassNames,
  DetailTabItem,
  DetailChipTone,
  DetailMenuAction,
  BreadcrumbItem as DetailBreadcrumbItem,
} from "./components/layout/DetailLayout";
export { DetailSectionShell } from "./components/layout/DetailSectionShell";
export {
  ResourceLayout,
  ResourceCard,
  FormLayout,
  FormLayoutGroup,
  // Not `FormField`: that name is the form schema's field type, exported from ./components/forms.
  ResourceField,
  SummaryRow,
  ProgressBar,
  RESOURCE_CARD_SURFACE,
} from "./components/layout/ResourceLayout";
export type {
  DetailSectionGroup,
  DetailSectionIcon,
  DetailSectionItem,
} from "./components/layout/DetailSectionShell";
export { default as ProgressMetricCell } from "./components/cells/ProgressMetricCell";
export {
  RecordLink,
  RecordChevron,
  hasRecordLinkTarget,
  type RecordLinkProps,
  type RecordChevronProps,
  type RecordLinkTarget,
} from "./components/RecordLink";
export { default as AdvancedFiltersPanel } from "./components/management/AdvancedFiltersPanel";
export type { AdvancedFiltersPanelProps } from "./components/management/AdvancedFiltersPanel";
export { default as AdvancedFiltersToggle } from "./components/management/AdvancedFiltersToggle";
export { default as ExportCsvButton, useExportCsvAction } from "./components/management/ExportCsvButton";
export { default as MoreActionsMenu } from "./components/management/MoreActionsMenu";
export type { MoreActionItem, MoreActionsMenuProps } from "./components/management/MoreActionsMenu";
export { default as RefreshButton } from "./components/management/RefreshButton";
export type { RefreshButtonProps } from "./components/management/RefreshButton";
export {
  PullToRefreshProvider,
  usePullToRefresh,
  usePageRefresh,
  type PageRefresh,
  type RefreshHandler,
} from "./context/PullToRefreshContext";
export type { AdvancedFiltersToggleProps } from "./components/management/AdvancedFiltersToggle";

export * from "./utils/formatters";
export * from "./utils/phone";
export * from "./utils/urlQueryState";
// Filter state that survives leaving and returning to a view.
export * from "./utils/viewFilterState";
export * from "./utils/queryCache";
// Paging a cursor-paginated list. `cursorPagination` walks cursors to reach an
// offset. `cursorTrail` remembers the cursors already walked, so Previous, and
// coming back to a saved page, cost one request instead of re-walking from the
// beginning.
export * from "./utils/cursorPagination";
export * from "./utils/cursorTrail";
// Reading the v2 envelope (`{ attributes, objects }`), and one cursor-paged GET
// built on it, which `toLoadOptions` and `fetchEveryPage` both take.
export * from "./utils/apiEnvelope";
export { createApiPageFetcher } from "./api_calls/apiPageFetcher";
export type { ApiPageFetcher, ApiPageFetcherOptions } from "./api_calls/apiPageFetcher";
// CSV export. `csvText` wraps an identifier as `="…"` so Excel keeps the
// leading zero on a CITAD bank code or an account number.
export * from "./utils/csvExport";
export * from "./utils/userScopes";
export * from "./utils/permissions";
export * from "./utils/conflictErrors";

export {
  DETAIL_HIDDEN_COLLAPSED_VALUE,
  writeDetailViewMode,
  readStoredDetailViewMode,
  resolveDetailViewMode,
  stripDetailViewModeFromPath,
  toDetailReturnUrl,
  getDetailReturnLocation,
  withReturnUrl,
  readReturnUrl,
  getDetailClosePath,
  useResolvedDetailViewMode,
  useDetailViewMode,
} from "./utils/detailViewMode";
export type {
  DetailViewModeState,
  DetailViewCollapsedState,
} from "./utils/detailViewMode";

export * from "./lib/touchTarget";
export * from "./components/ui/avatar";
export * from "./components/ui/badge";
export * from "./components/ui/button";
export * from "./components/ui/card";
export * from "./components/ui/checkbox";
export * from "./components/ui/dialog";
export * from "./components/ui/dropdown-menu";
export * from "./components/ui/input";
export * from "./components/ui/phone-input";
export * from "./components/ui/label";
export * from "./components/ui/popover";
export * from "./components/ui/progress";
export * from "./components/ui/radio-group";
export * from "./components/ui/scroll-area";
export * from "./components/ui/searchable-select";
export * from "./components/ui/select";
export * from "./components/ui/separator";
export * from "./components/ui/sheet";
export * from "./components/ui/switch";
export * from "./components/ui/table";
export * from "./components/ui/tabs";
export * from "./components/ui/filter-pills";
export { MultiSelect } from "./components/ui/multi-select";
export type { MultiSelectOption, MultiSelectProps } from "./components/ui/multi-select";
// Tags on a resource: TagInput authors them, TagFilter narrows a list by them.
// `normalizeTag`/`normalizeTags` are exported alongside because they have to
// match the API's `normalize_tags` — callers building a query string need the
// same canonical form the chips show.
export * from "./components/ui/tag-filter";
export * from "./components/ui/tag-input";
export * from "./components/ui/textarea";

// How an app re-skins the shared primitives without forking them: a layer of
// Tailwind classes merged between the built-in variant classes and the caller's
// `className`. Registered once at boot like `configureApi`; see
// `config/uiPreset` for why tokens alone are not enough.
export { configureUIPreset, getUIPreset, uiPresetClass } from "./config/uiPreset";
export type { UIPreset, UIPresetSlot, UIPresetSlotArgs } from "./config/uiPreset";

// Transient app-wide status. `GlobalStatusQueryBridge` wires TanStack Query
// errors into it; `DashboardLayout` renders the status below `md`, where the
// desktop header that normally carries it is hidden.
export {
  GlobalStatusProvider,
  useGlobalStatus,
  useGlobalStatusOptional,
} from "./context/GlobalStatusContext";
export type { GlobalStatus, GlobalStatusTone } from "./context/GlobalStatusContext";
export { default as GlobalStatusQueryBridge, GlobalStatusRetry } from "./components/GlobalStatusQueryBridge";

export { NotificationProvider, useNotifications } from "./context/NotificationContext";
export type { NotificationContextValue } from "./context/NotificationContext";
export {
  MobileFABProvider,
  useMobileFABContext,
  useMobileFAB,
  MobileFloatingActionButton,
} from "./context/MobileFABContext";
export type {
  MobileFABConfig,
  MobileFABContextValue,
  MobileFloatingActionButtonProps,
} from "./context/MobileFABContext";
export type {
  UserNotification,
  NotificationPriority,
  NotificationPriorityKind,
} from "./api_calls/notifications";
export {
  fetchUserNotifications,
  getNotificationPriorityKind,
  isImmediateNotification,
  isInformativeNotification,
  isUrgentNotification,
  markNotificationRead,
  safeNotificationLink,
  shouldMarkNotificationReadOnView,
} from "./api_calls/notifications";
// Staff-side notification management (`/v2/notifications`): types, calls and
// pure helpers. The table, detail view and send dialog stay in each app.
export type {
  EditableNotificationField,
  ManagementNotification,
  ManagementNotificationRow,
  NotificationAffectedArea,
  NotificationAudience,
  NotificationChannel,
  NotificationConfig,
  NotificationPatchRequest,
  NotificationPostRequest,
  NotificationReader,
  NotificationRecipientGroup,
  NotificationTransport,
} from "./api_calls/managementNotifications";
export {
  EDITABLE_NOTIFICATION_FIELDS,
  buildNotificationPatch,
  changedNotificationFields,
  createNotification,
  deleteNotification,
  deriveManagementNotification,
  fetchAllManagementNotifications,
  managementNotificationsPage,
  notificationReadersPage,
  patchNotification,
  readManagementNotification,
  readNotificationReader,
  toNotificationRow,
} from "./api_calls/managementNotifications";
export { default as NotificationBell } from "./components/notifications/NotificationBell";
export { default as PushNotificationsToggle } from "./components/notifications/PushNotificationsToggle";
export type { PushNotificationsToggleProps } from "./components/notifications/PushNotificationsToggle";
export { LiveEventsProvider, useLiveEvent, useLiveTopic } from "./context/LiveEventsContext";
export type { LiveEventMessage } from "./context/LiveEventsContext";
export {
    LiveEventsHttpError,
    createSseParser,
    liveEventsUrl,
    readLiveEvents,
    toLiveEvent,
} from "./api_calls/liveEvents";
export type { LiveEvent } from "./api_calls/liveEvents";
export { usePushNotifications, usePushSetupNeeded } from "./hooks/usePushNotifications";
export type {
    PushNotificationsState,
    PushSetupState,
    UsePushNotificationsOptions,
} from "./hooks/usePushNotifications";
export {
    fetchPushPublicKey,
    isAppleMobile,
    isPushUnavailableError,
    pushSupport,
    registerPushDevice,
    removePushDevice,
    sendTestPush,
    urlBase64ToUint8Array,
} from "./api_calls/pushNotifications";
export type {
    PushApp,
    PushDevice,
    PushEnvironment,
    PushSupport,
} from "./api_calls/pushNotifications";
export { default as UserNotificationsView } from "./components/notifications/UserNotificationsView";
export { default as ImmediateNotificationDialog } from "./components/notifications/ImmediateNotificationDialog";
export { default as UrgentNotificationBanner } from "./components/notifications/UrgentNotificationBanner";
export { default as NotificationLink } from "./components/notifications/NotificationLink";
export type { NotificationLinkProps } from "./components/notifications/NotificationLink";

// "Report a problem": `DashboardLayout`'s `reportProblem` prop mounts it in the
// shell; the provider and buttons are for a shell that is not DashboardLayout.
export {
  defaultReportCategory,
  ReportProblemButton,
  ReportProblemMenuButton,
  ReportProblemProvider,
  reportContextLabel,
  useReportProblem,
} from "./components/report/ReportProblem";
export type {
  ReportProblemButtonProps,
  ReportProblemConfig,
  ReportProblemContextValue,
  ReportProblemMenuButtonProps,
  ReportProblemProviderProps,
} from "./components/report/ReportProblem";
export {
  default as ReportDialog,
  isAcceptedReportAttachment,
  MAX_REPORT_ATTACHMENT_BYTES,
  MAX_REPORT_EVIDENCE,
  REPORT_ATTACHMENT_TYPES,
} from "./components/report/ReportDialog";
export type { ReportDialogProps, ReportProblemCategory } from "./components/report/ReportDialog";
export { dataUrlToBlob, submitReport } from "./components/report/submitReport";
export type { ReportSubmission, SubmittedReport } from "./components/report/submitReport";
export {
  createFeedbackTicket,
  requestFeedbackTicketUpload,
  uploadFeedbackTicketFile,
} from "./api_calls/feedbackTickets";
export type {
  FeedbackTicket,
  FeedbackTicketAttachmentRef,
  FeedbackTicketCategory,
  FeedbackTicketCreate,
  FeedbackTicketPriority,
  FeedbackTicketQueue,
  FeedbackTicketReportType,
  FeedbackTicketUploadTicket,
} from "./api_calls/feedbackTickets";

export { default as TrendChart } from "./components/charts/TrendChart";
export type { TrendPoint, TrendSeries } from "./components/charts/TrendChart";
export { default as FunnelBars } from "./components/charts/FunnelBars";
export type { FunnelStage } from "./components/charts/FunnelBars";
export { default as CategoryBars } from "./components/charts/CategoryBars";
export type { CategoryDatum } from "./components/charts/CategoryBars";
export { default as DonutChart } from "./components/charts/DonutChart";
export { default as StatTile } from "./components/charts/StatTile";
export { default as ScoreDistributionChart } from "./components/charts/ScoreDistributionChart";
export type {
  ScoreDistributionBin,
  ScoreDistributionChartProps,
} from "./components/charts/ScoreDistributionChart";
export { default as ChartLegend } from "./components/charts/ChartLegend";
export type { ChartLegendItem } from "./components/charts/ChartLegend";
export { getChartPalette, skillColor, useChartPalette } from "./components/charts/palette";
export type { ChartColorMode, ChartPalette, ChartSkill } from "./components/charts/palette";
export { default as LineChart } from "./components/charts/LineChart";
export type { LineChartBand, LineChartProps, LineChartSeries } from "./components/charts/LineChart";

// The widget home: a board of user-arranged widgets saved in the user's own
// `info`. The template draws the board, gallery and edit mode; an app supplies
// a registry of `WidgetDefinition`s (each fetching its own data) and defaults.
export { default as WidgetBoard } from "./components/widgets/WidgetBoard";
export type { WidgetBoardProps } from "./components/widgets/WidgetBoard";
export {
  WidgetEmpty,
  WidgetError,
  WidgetList,
  WidgetQueryState,
  WidgetSkeleton,
  WidgetStat,
} from "./components/widgets/WidgetBodies";
export type { WidgetListRow, WidgetQueryLike } from "./components/widgets/WidgetBodies";
export { WidgetAllLink, WidgetFooter } from "./components/widgets/WidgetFooter";
export { useFitRows } from "./components/widgets/useFitRows";
export type { FitRows, FitRowsOptions } from "./components/widgets/useFitRows";
export {
  availableWidgets,
  isWidgetAvailable,
  normaliseLayout,
} from "./components/widgets/layout";
export { isWidgetStack, WIDGET_SIZES } from "./components/widgets/types";
export type {
  AnyWidgetDefinition,
  WidgetDefaults,
  WidgetDefinition,
  WidgetItem,
  WidgetLayout,
  WidgetLayoutEntry,
  WidgetRegistry,
  WidgetRenderProps,
  WidgetSize,
  WidgetStack,
  WidgetStackChild,
} from "./components/widgets/types";
export { patchCurrentUserInfo } from "./api_calls/UserData";

// The authed transport, shared so that how auth travels is decided once for
// every app.
export {
  fetchWithRefresh,
  fetchWithRetryAfter,
  refreshAccessToken,
  configureSessionRenewal,
  AUTH_SESSION_EXPIRED_EVENT,
} from "./api_calls/fetchWithRefresh";
export {
  IDEMPOTENCY_KEY_HEADER,
  newOperation,
  runOperation,
  type IdempotentOperation,
} from "./api_calls/idempotency";
export {
  getAccessToken,
  setAccessToken,
  clearAccessToken,
  getAccessTokenExpiry,
} from "./auth/accessToken";

// Why a request failed, rather than that it did. `NetworkError` arrives on its
// own — every request already goes through the transport above, so a dead
// server names the endpoint instead of saying "Failed to fetch". `ApiError`
// needs the call site: `await throwIfNotOk(response, "Failed to fetch tests")`
// throws "Failed to fetch tests: <status> <statusText>" with the API's own
// explanation following the status.
export {
  ApiError,
  errorMessage,
  NetworkError,
  throwIfNotOk,
  toApiError,
} from "./api_calls/apiErrors";
