import type { ComponentType } from "react";
import Button from "./button";
import IconButton from "./icon-button";
import CloseButton from "./close-button";
import LinkButton from "./link-button";
import ToggleButton from "./toggle-button";
import FloatingActionButton from "./floating-action-button";
import BottomActionBar from "./bottom-action-bar";
import PressableFeedback from "./pressable-feedback";
import TextField from "./text-field";
import Input from "./input";
import SecureField from "./secure-field";
import TextArea from "./text-area";
import SearchField from "./search-field";
import AutocompleteDemo from "./autocomplete";
import InputGroup from "./input-group";
import InputOtp from "./input-otp";
import Label from "./label";
import Description from "./description";
import FieldError from "./field-error";
import ControlField from "./control-field";
import Checkbox from "./checkbox";
import Switch from "./switch";
import RadioGroup from "./radio-group";
import ChoiceCard from "./choice-card";
import SegmentedControl from "./segmented-control";
import Slider from "./slider";
import RangeSlider from "./range-slider";
import Stepper from "./stepper";
import ColorPicker from "./color-picker";
import Select from "./select";
import DatePicker from "./date-picker";
import TimePicker from "./time-picker";
import DateRangePicker from "./date-range-picker";
import Calendar from "./calendar";
import ListRow from "./list-row";
import SwipeActions from "./swipe-actions";
import ReorderableList from "./reorderable-list";
import Grid from "./grid";
import ReorderableGrid from "./reorderable-grid";
import DataTable from "./data-table";
import Chat from "./chat";
import Chip from "./chip";
import TagGroup from "./tag-group";
import Menu from "./menu";
import Accordion from "./accordion";
import Tabs from "./tabs";
import NavigationDrawerDemo from "./navigation-drawer";
import CarouselDemo from "./carousel";
import Dialog from "./dialog";
import ActionSheet from "./action-sheet";
import Sheet from "./sheet";
import PersistentSheet from "./persistent-sheet";
import Popover from "./popover";
import TooltipDemo from "./tooltip";
import Toast from "./toast";
import Alert from "./alert";
import Progress from "./progress";
import Timeline from "./timeline";
import Gauge from "./gauge";
import LineChart from "./line-chart";
import BarChart from "./bar-chart";
import RingChart from "./ring-chart";
import Sparkline from "./sparkline";
import LiveLine from "./live-line";
import Skeleton from "./skeleton";
import BorderBeam from "./border-beam";
import ThinkingOrb from "./thinking-orb";
import VoiceGlow from "./voice-glow";
import VoiceRing from "./voice-ring";
import LiquidMetal from "./liquid-metal";
import GenerationLoader from "./generation-loader";
import Gooey from "./gooey";
import Badge from "./badge";
import EmptyState from "./empty-state";
import Card from "./card";
import Surface from "./surface";
import Separator from "./separator";
import GlassSurface from "./glass-surface";
import ScrollShadow from "./scroll-shadow";
import Avatar from "./avatar";
import Text from "./text";
import ImageViewerDemo from "./image-viewer";
import Updates, { updatesDemoEntry } from "./updates";
import Foldables, { foldablesDemoEntry } from "./foldables";

import Keypad from "./keypad";
import AmountField from "./amount-field";
import ExchangePair from "./exchange-pair";
import PasscodeLock from "./passcode-lock";
import SummaryList from "./summary-list";
import ActivityList from "./activity-list";
import SlideToConfirm from "./slide-to-confirm";

/** One demo screen per catalog family. Each demo file owns its examples and strings. */
export const demos: Record<string, ComponentType> = {
  button: Button,
  "icon-button": IconButton,
  "close-button": CloseButton,
  "link-button": LinkButton,
  "toggle-button": ToggleButton,
  "floating-action-button": FloatingActionButton,
  "bottom-action-bar": BottomActionBar,
  "pressable-feedback": PressableFeedback,
  "text-field": TextField,
  input: Input,
  "secure-field": SecureField,
  "text-area": TextArea,
  "search-field": SearchField,
  autocomplete: AutocompleteDemo,
  "input-group": InputGroup,
  "input-otp": InputOtp,
  label: Label,
  description: Description,
  "field-error": FieldError,
  "control-field": ControlField,
  checkbox: Checkbox,
  switch: Switch,
  "radio-group": RadioGroup,
  "choice-card": ChoiceCard,
  "segmented-control": SegmentedControl,
  slider: Slider,
  "range-slider": RangeSlider,
  stepper: Stepper,
  "color-picker": ColorPicker,
  select: Select,
  "date-picker": DatePicker,
  "time-picker": TimePicker,
  "date-range-picker": DateRangePicker,
  calendar: Calendar,
  "list-row": ListRow,
  "swipe-actions": SwipeActions,
  "reorderable-list": ReorderableList,
  grid: Grid,
  "reorderable-grid": ReorderableGrid,
  "data-table": DataTable,
  chat: Chat,
  chip: Chip,
  "tag-group": TagGroup,
  menu: Menu,
  accordion: Accordion,
  tabs: Tabs,
  "navigation-drawer": NavigationDrawerDemo,
  carousel: CarouselDemo,
  dialog: Dialog,
  "action-sheet": ActionSheet,
  sheet: Sheet,
  "persistent-sheet": PersistentSheet,
  popover: Popover,
  tooltip: TooltipDemo,
  toast: Toast,
  alert: Alert,
  progress: Progress,
  timeline: Timeline,
  gauge: Gauge,
  "line-chart": LineChart,
  "bar-chart": BarChart,
  "ring-chart": RingChart,
  sparkline: Sparkline,
  "live-line": LiveLine,
  skeleton: Skeleton,
  badge: Badge,
  "empty-state": EmptyState,
  card: Card,
  surface: Surface,
  separator: Separator,
  "glass-surface": GlassSurface,
  "scroll-shadow": ScrollShadow,
  avatar: Avatar,
  text: Text,
  "image-viewer": ImageViewerDemo,
  keypad: Keypad,
  "amount-field": AmountField,
  "exchange-pair": ExchangePair,
  "passcode-lock": PasscodeLock,
  "summary-list": SummaryList,
  "activity-list": ActivityList,
  "slide-to-confirm": SlideToConfirm,
  "border-beam": BorderBeam,
  "thinking-orb": ThinkingOrb,
  "voice-glow": VoiceGlow,
  "voice-ring": VoiceRing,
  "liquid-metal": LiquidMetal,
  "generation-loader": GenerationLoader,
  gooey: Gooey,
  [updatesDemoEntry.slug]: Updates,
  [foldablesDemoEntry.slug]: Foldables,
};

/** Demos that fill the screen with their own bottom chrome, so the floating theme controls stay out. */
export const immersiveDemos: ReadonlySet<string> = new Set(["persistent-sheet"]);
