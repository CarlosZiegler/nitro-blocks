import type { NativePartStyle, StyleContext } from "../parts";
import type { TextVariant } from "./tokens";

/** Static defaults for a named part. A text role supplies size, line height, weight and font. */
export interface ThemePartStyle extends NativePartStyle {
  text?: NonNullable<NativePartStyle["text"]> & { variant?: TextVariant };
}

type Parts<Part extends string> = Partial<Record<Part, ThemePartStyle>>;

export interface ComponentTheme<Part extends string, Variant extends string, Size extends string> {
  /** Overrides shared by every variant and size. */
  parts?: Parts<Part>;
  /** Part overrides for one variant. */
  variants?: Partial<Record<Variant, Parts<Part>>>;
  /** Part overrides for one size, applied after the variant. */
  sizes?: Partial<Record<Size, Parts<Part>>>;
}

type Styling<Props extends { styles?: unknown }> = NonNullable<Props["styles"]>;
type StyleArgument<Callback> = Callback extends (context: infer Argument) => NativePartStyle
  ? Argument : never;
type Context<Props extends { styles?: unknown }> = StyleArgument<Styling<Props>[keyof Styling<Props>]>;
type Recipe<Props extends { styles?: unknown }> = Context<Props> extends
  StyleContext<infer Variant, infer Size, unknown>
  ? ComponentTheme<Extract<keyof Styling<Props>, string>, Variant, Size>
  : never;

/** App-wide defaults keyed by family. Part, variant and size keys match that family's styles API. */
export interface ComponentThemes {
  accordion?: Recipe<import("../components/accordion/accordion").AccordionProps>;
  actionSheet?: Recipe<import("../components/action-sheet/action-sheet").ActionSheetProps>;
  alert?: Recipe<import("../components/alert/alert").AlertProps>;
  avatar?: Recipe<import("../components/avatar/avatar").AvatarProps>;
  badge?: Recipe<import("../components/badge/badge").BadgeProps>;
  barChart?: Recipe<import("../components/bar-chart/bar-chart").BarChartProps>;
  bottomActionBar?: Recipe<import("../components/bottom-action-bar/bottom-action-bar").BottomActionBarProps>;
  button?: Recipe<import("../components/button/button").ButtonProps>;
  calendar?: Recipe<import("../components/calendar/types").CalendarProps>;
  card?: Recipe<import("../components/card/card").CardStaticProps>;
  carousel?: Recipe<import("../components/carousel/carousel").CarouselProps<unknown>>;
  chat?: Recipe<import("../components/chat/chat").ChatProps>;
  checkbox?: Recipe<import("../components/checkbox/checkbox").CheckboxProps>;
  chip?: Recipe<import("../components/chip/chip").ChipProps>;
  choiceCard?: Recipe<import("../components/choice-card/choice-card").ChoiceCardProps>;
  closeButton?: Recipe<import("../components/close-button/close-button").CloseButtonProps>;
  colorPicker?: Recipe<import("../components/color-picker/color-picker").ColorPickerProps>;
  controlField?: Recipe<import("../components/control-field/control-field").ControlFieldProps>;
  dataTable?: Recipe<import("../components/data-table/data-table").DataTableProps<unknown>>;
  datePicker?: Recipe<import("../components/date-picker/date-picker").DatePickerProps>;
  dateRangePicker?: Recipe<import("../components/date-range-picker/date-range-picker").DateRangePickerProps>;
  description?: Recipe<import("../components/description/description").DescriptionProps>;
  dialog?: Recipe<import("../components/dialog/dialog-context").DialogProps>;
  emptyState?: Recipe<import("../components/empty-state/empty-state").EmptyStateProps>;
  fieldError?: Recipe<import("../components/field-error/field-error").FieldErrorProps>;
  floatingActionButton?: Recipe<import("../components/floating-action-button/floating-action-button").FloatingActionButtonProps>;
  gauge?: Recipe<import("../components/gauge/gauge").GaugeProps>;
  glassSurface?: Recipe<import("../components/glass-surface/glass-surface").GlassSurfaceProps>;
  grid?: Recipe<import("../components/grid/grid").GridProps<{ key: string }>>;
  iconButton?: Recipe<import("../components/icon-button/icon-button").IconButtonProps>;
  imageViewer?: Recipe<import("../components/image-viewer/image-viewer").ImageViewerProps>;
  input?: Recipe<import("../components/input/input").InputProps>;
  inputGroup?: Recipe<import("../components/input-group/input-group").InputGroupProps>;
  inputOtp?: Recipe<import("../components/input-otp/input-otp").InputOTPProps>;
  label?: Recipe<import("../components/label/label").LabelProps>;
  lineChart?: Recipe<import("../components/line-chart/line-chart").LineChartProps>;
  linkButton?: Recipe<import("../components/link-button/link-button").LinkButtonProps>;
  listRow?: Recipe<import("../components/list-row/row").ListRowProps>;
  listSection?: Recipe<import("../components/list-row/section").ListSectionProps>;
  liveLine?: Recipe<import("../components/live-line/live-line").LiveLineProps>;
  menu?: Recipe<import("../components/menu/menu").MenuProps>;
  pageIndicator?: Recipe<import("../components/carousel/page-indicator").PageIndicatorProps>;
  popover?: Recipe<import("../components/popover/popover").PopoverProps>;
  pressableFeedback?: Recipe<import("../components/pressable-feedback/pressable-feedback").PressableFeedbackProps>;
  progress?: Recipe<import("../components/progress/progress").ProgressProps>;
  radioGroup?: Recipe<import("../components/radio-group/radio-group").RadioGroupProps>;
  rangeSlider?: Recipe<import("../components/range-slider/range-slider").RangeSliderProps>;
  reorderableGrid?: Recipe<import("../components/reorderable-grid/reorderable-grid").ReorderableGridProps<{ key: string; label: string }>>;
  reorderableList?: Recipe<import("../components/reorderable-list/reorderable-list").ReorderableListProps<{ key: string; label: string }>>;
  ringChart?: Recipe<import("../components/ring-chart/ring-chart").RingChartProps>;
  scrollShadow?: Recipe<import("../components/scroll-shadow/scroll-shadow").ScrollShadowProps>;
  searchField?: Recipe<import("../components/search-field/search-field").SearchFieldProps>;
  secureField?: Recipe<import("../components/secure-field/secure-field").SecureFieldProps>;
  segmentedControl?: Recipe<import("../components/segmented-control/segmented-control").SegmentedControlProps>;
  select?: Recipe<import("../components/select/select").SelectProps>;
  separator?: Recipe<import("../components/separator/separator").SeparatorProps>;
  sheet?: Recipe<import("../components/sheet/sheet").SheetProps>;
  skeleton?: Recipe<import("../components/skeleton/skeleton").SkeletonProps>;
  slider?: Recipe<import("../components/slider/slider").SliderProps>;
  sparkline?: Recipe<import("../components/sparkline/sparkline").SparklineProps>;
  stepper?: Recipe<import("../components/stepper/stepper").StepperProps>;
  surface?: Recipe<import("../components/surface/surface").SurfaceProps>;
  swipeActions?: Recipe<import("../components/swipe-actions/swipe-actions").SwipeActionsProps>;
  switch?: Recipe<import("../components/switch/switch").SwitchProps>;
  tabs?: Recipe<import("../components/tabs/tabs").TabsProps>;
  tagGroup?: Recipe<import("../components/tag-group/tag-group").TagGroupProps>;
  text?: Recipe<import("../components/text/text").TextProps>;
  textArea?: Recipe<import("../components/text-area/text-area").TextAreaProps>;
  textField?: Recipe<import("../components/text-field/text-field").TextFieldProps>;
  timePicker?: Recipe<import("../components/time-picker/time-picker").TimePickerProps>;
  timeline?: Recipe<import("../components/timeline/timeline").TimelineProps>;
  toast?: Recipe<import("../components/toast/toast").ToastRegionProps>;
  toggleButton?: Recipe<import("../components/toggle-button/toggle-button").ToggleButtonProps>;
  toggleButtonGroup?: Recipe<import("../components/toggle-button/toggle-button").ToggleButtonGroupProps>;
  toolbar?: Recipe<import("../components/glass-surface/toolbar").ToolbarProps>;
}
