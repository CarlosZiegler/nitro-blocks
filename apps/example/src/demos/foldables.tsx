import { useMemo, useState } from "react";
import { Platform } from "nitro-ui-core";
import { ScrollView, ScrollViewContent, Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { createSplitNavigator, useNavigation, useRoute, type SplitNavigationProp } from "nitro-ui-navigation";
import { useHingeAngle, useWindowLayout, type LayoutRect } from "nitro-blocks-foldable";
import { Alert } from "nitro-blocks/alert";
import { Button } from "nitro-blocks/button";
import { Dialog } from "nitro-blocks/dialog";
import { Input } from "nitro-blocks/input";
import {
  FoldAwareSplit,
  FoldSafeContainer,
  FoldSafeOverlays,
  TabletopLayout,
  useAdaptiveGridPanes,
  useFoldSplit,
  useFoldSidebarWidth,
  useTabletopFolded,
} from "nitro-blocks/foldable";
import { LineChart, type ChartSeries } from "nitro-blocks/line-chart";
import { ListRow, ListSection } from "nitro-blocks/list-row";
import { Popover } from "nitro-blocks/popover";
import { SegmentedControl } from "nitro-blocks/segmented-control";
import { Slider } from "nitro-blocks/slider";
import { Switch } from "nitro-blocks/switch";
import { Toast, createToaster } from "nitro-blocks/toast";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { CONTROL_BAR_CLEARANCE } from "../shell/ControlBar";
import { DemoIntro } from "../shell/DemoIntro";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    title: "Foldables",
    description:
      "Live window layout, a book split and a tabletop chart on iPhone Duo and foldables.",
    example: "Example",
    exampleDescription: "Switch layouts to see how content adapts to a fold.",
    sections: "Foldables demo",
    layout: "Layout",
    book: "Book",
    tabletop: "Tabletop",
    split: "Split",
    values: "Window",
    posture: "Posture",
    window: "Window size",
    widthClass: "Width class",
    heightClass: "Height class",
    orientation: "Orientation",
    foldable: "Foldable",
    spanning: "Fold crosses the window",
    separating: "Separating",
    hinge: "Fold",
    foldOrientation: "Fold orientation",
    barEdge: "Vertical bar",
    occlusions: "Occluded regions",
    hingeStatus: "Hinge status",
    columns: "Grid columns",
    angle: "Hinge angle",
    angleOff: "Off",
    angleDegrees: "{value}°",
    streamAngle: "Stream the hinge angle",
    yes: "Yes",
    no: "No",
    none: "None",
    size: "{width} × {height}",
    rect: "x {x}, y {y}, {width} × {height}",
    overlays: "Overlays",
    overlaysHint: "Open these while the device is half open: they stay on one side of the fold.",
    dialog: "Show dialog",
    dialogTitle: "Rename collection",
    dialogMessage: "The new name appears on every device signed in to your account.",
    cancel: "Cancel",
    rename: "Rename",
    collectionName: "Collection name",
    popover: "Show popover",
    popoverTitle: "Shared with your team",
    popoverMessage: "Everyone on the team can view and comment on this collection.",
    close: "Close",
    toast: "Show toast",
    toastMessage: "Collection saved",
    dismiss: "Dismiss",
    notes: "Notes",
    noteDetail: "Note",
    back: "All notes",
    selectNote: "Choose a note to read it here.",
    chart: "Steps this week",
    chartSummary: "Steps rose from 6,100 on Monday to 11,800 on Sunday.",
    days: "Mon,Tue,Wed,Thu,Fri,Sat,Sun",
    range: "Range",
    week: "Week",
    month: "Month",
    goal: "Daily goal",
    steps: "{value} steps",
    tabletopHint:
      "Half open the device on a table: the chart stays upright and the controls lie flat.",
    flatHint: "Open flat or closed, the controls sit below the chart.",
    nonFoldableTitle: "Not a foldable device",
    nonFoldableDescription: "This device has no hinge. The layout adapts to the window size.",
    nonFoldableAngle: "Not available",
    nonFoldableOverlays: "Overlays can use the full window here.",
    nonFoldableBook: "Not a foldable device — panes follow the window size.",
    nonFoldableTabletop: "Not a foldable device — controls stay below the chart.",
    nonFoldableSplit: "Not a foldable device — navigation follows the window size.",
  },
});

const notes = [
  {
    key: "trip",
    title: "Trip to Lisbon",
    body: "Book the tram tour, pack the light jacket and confirm the dinner on Friday at eight.",
  },
  {
    key: "garden",
    title: "Garden plan",
    body: "Tomatoes along the fence, basil by the door and a second row of beans in May.",
  },
  {
    key: "reading",
    title: "Reading list",
    body: "Finish the second part of the novel, then start the essays on design and memory.",
  },
  {
    key: "groceries",
    title: "Groceries",
    body: "Oats, lemons, olive oil, two kinds of cheese and coffee beans for the week.",
  },
  {
    key: "ideas",
    title: "Weekend ideas",
    body: "Morning run by the river, the photo exhibition and a long lunch with friends.",
  },
];

const steps = [6100, 7400, 6900, 8800, 9600, 10400, 11800];
type Section = "layout" | "book" | "tabletop" | "split";
const sections: readonly Section[] = ["layout", "book", "tabletop", "split"];
const initialSection: Section = sections.includes(launch.section as Section)
  ? (launch.section as Section)
  : "layout";
const toaster = createToaster();

const round = (value: number) => Math.round(value * 10) / 10;

export const foldablesDemoEntry = {
  slug: "foldables",
  title: strings.en.title,
  description: strings.en.description,
};

export default function FoldablesDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [section, setSection] = useState<Section>(initialSection);
  const insets = useSafeAreaInsets();
  return (
    <FoldSafeOverlays>
      <View layout={{ flex: 1 }} style={{ background: tokens.colors.background }}>
        {/* The intro and the switcher stay on the leading half, never across the fold. */}
        <FoldSafeContainer pane="leading" layout={{ flex: 0 }}>
          <View
            layout={{
              paddingHorizontal: Platform.OS === "ios" ? tokens.spacing.gutter : tokens.spacing.xs,
              paddingTop: tokens.spacing.lg,
              paddingBottom: tokens.spacing.sm,
              gap: tokens.spacing.xxxl,
            }}
          >
            <DemoIntro />
            <DemoSection title={t.example} description={t.exampleDescription}>
              <SegmentedControl.Root
                label={t.sections}
                size="sm"
                layout={{ minHeight: 48 }}
                value={section}
                onValueChange={(value) => setSection(value as Section)}
              >
                <SegmentedControl.Segment value="layout" label={t.layout} />
                <SegmentedControl.Segment value="book" label={t.book} />
                <SegmentedControl.Segment value="tabletop" label={t.tabletop} />
                <SegmentedControl.Segment value="split" label={t.split} />
              </SegmentedControl.Root>
            </DemoSection>
          </View>
        </FoldSafeContainer>
        <View
          layout={{
            flex: 1,
            marginBottom: insets.bottom + CONTROL_BAR_CLEARANCE - tokens.spacing.md,
          }}
        >
          {section === "layout" ? (
            <LayoutSection />
          ) : section === "book" ? (
            <BookSection />
          ) : section === "tabletop" ? (
            <TabletopSection />
          ) : (
            <SplitSection />
          )}
        </View>
        <Toast.Region
          toaster={toaster}
          dismissLabel={t.dismiss}
          layout={{ bottom: insets.bottom + CONTROL_BAR_CLEARANCE }}
        />
      </View>
    </FoldSafeOverlays>
  );
}

function Value({ label, value }: { label: string; value: string }) {
  const { tokens } = useTheme();
  return (
    <View
      layout={{
        flexDirection: "row",
        justifyContent: "space-between",
        gap: tokens.spacing.md,
        paddingVertical: tokens.spacing.xxs,
      }}
    >
      <Text {...textStyle(tokens, "subheadline", tokens.colors.muted)}>{label}</Text>
      <Text {...textStyle(tokens, "subheadline")} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function LayoutSection() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const layout = useWindowLayout();
  const columns = useAdaptiveGridPanes().map((pane) => pane.columns).join(" + ");
  const [streaming, setStreaming] = useState(false);
  const angle = useHingeAngle({ enabled: layout.isFoldable && streaming });
  const yesNo = (value: boolean) => (value ? t.yes : t.no);
  const rect = (value: LayoutRect | undefined) =>
    value
      ? format(t.rect, {
          x: round(value.x),
          y: round(value.y),
          width: round(value.width),
          height: round(value.height),
        })
      : t.none;
  const dialogActions = useMemo(
    () => [{ id: "rename", label: t.rename, onPress() {} }],
    [t.rename],
  );
  const page = {
    paddingHorizontal: tokens.spacing.gutter,
    paddingVertical: tokens.spacing.md,
    gap: tokens.spacing.sm,
  };
  const valuesContent = (
    <>
      {!layout.isFoldable ? (
        <Alert.Root
          title={t.nonFoldableTitle}
          description={t.nonFoldableDescription}
          intent="default"
          variant="soft"
        />
      ) : null}
      <Text {...textStyle(tokens, "headline")}>{t.values}</Text>
      <Value label={t.posture} value={layout.posture} />
      <Value
        label={t.window}
        value={format(t.size, {
          width: round(layout.windowSize.width),
          height: round(layout.windowSize.height),
        })}
      />
      <Value label={t.widthClass} value={layout.widthSizeClass} />
      <Value label={t.heightClass} value={layout.heightSizeClass} />
      <Value label={t.orientation} value={layout.orientation} />
      <Value label={t.foldable} value={yesNo(layout.isFoldable)} />
      <Value label={t.hingeStatus} value={layout.hingeStatus} />
      <Value label={t.spanning} value={yesNo(layout.isSpanning)} />
      <Value label={t.separating} value={yesNo(layout.isSeparating)} />
      <Value label={t.hinge} value={rect(layout.hinge)} />
      <Value label={t.foldOrientation} value={layout.foldOrientation ?? t.none} />
      <Value label={t.barEdge} value={layout.verticalBarEdge} />
      <Value label={t.occlusions} value={String(layout.occlusions.length)} />
      <Value label={t.columns} value={columns} />
      <Value
        label={t.angle}
        value={
          !layout.isFoldable
            ? t.nonFoldableAngle
            : angle
              ? format(t.angleDegrees, { value: Math.round(angle.angle) })
              : t.angleOff
        }
      />
      <Switch.Root
        label={t.streamAngle}
        value={layout.isFoldable && streaming}
        disabled={!layout.isFoldable}
        onValueChange={setStreaming}
      />
    </>
  );
  const overlaysContent = (
    <>
      <Text {...textStyle(tokens, "headline")}>{t.overlays}</Text>
      <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
        {layout.isFoldable ? t.overlaysHint : t.nonFoldableOverlays}
      </Text>
      <Dialog.Root
        label={t.dialog}
        variant="custom"
        title={t.dialogTitle}
        description={t.dialogMessage}
        cancelLabel={t.cancel}
        actions={dialogActions}
      >
        <Dialog.Trigger />
        <Dialog.Content>
          <Dialog.Title />
          <Dialog.Description />
          <Input.Root label={t.collectionName} placeholder={t.collectionName} />
          <Dialog.Action id="rename" />
          <Dialog.Cancel />
        </Dialog.Content>
      </Dialog.Root>
      <Popover.Root
        label={t.popover}
        title={t.popoverTitle}
        message={t.popoverMessage}
        closeLabel={t.close}
      />
      <Button.Root
        label={t.toast}
        variant="secondary"
        onPress={() => {
          toaster.show({ message: t.toastMessage, intent: "success" }, "user");
        }}
      />
    </>
  );
  if (layout.widthSizeClass === "compact" && !layout.isSeparating) {
    return (
      <FoldSafeContainer pane="none">
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent layout={{ ...page, gap: tokens.spacing.md, paddingBottom: tokens.spacing.xl }}>
            <View layout={{ gap: tokens.spacing.sm }}>{valuesContent}</View>
            <View layout={{ gap: tokens.spacing.sm }}>{overlaysContent}</View>
          </ScrollViewContent>
        </ScrollView>
      </FoldSafeContainer>
    );
  }
  return (
    <FoldAwareSplit.Root compactPane="stack" ratio={0.55}>
      <FoldAwareSplit.Primary label={t.values}>
        <FoldSafeContainer pane="none">
          <ScrollView layout={{ flex: 1 }}>
            <ScrollViewContent layout={page}>{valuesContent}</ScrollViewContent>
          </ScrollView>
        </FoldSafeContainer>
      </FoldAwareSplit.Primary>
      <FoldAwareSplit.Secondary label={t.overlays}>
        <FoldSafeContainer pane="none">
          <ScrollView layout={{ flex: 1 }}>
            <ScrollViewContent layout={page}>{overlaysContent}</ScrollViewContent>
          </ScrollView>
        </FoldSafeContainer>
      </FoldAwareSplit.Secondary>
    </FoldAwareSplit.Root>
  );
}

function BookSection() {
  const t = useStrings(strings);
  const isFoldable = useWindowLayout((layout) => layout.isFoldable);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  return (
    <FoldAwareSplit.Root compactPane={selected ? "secondary" : "primary"}>
      <FoldAwareSplit.Primary label={t.notes}>
        <FoldSafeContainer pane="none">
          <ScrollView layout={{ flex: 1 }}>
            <ScrollViewContent>
              <ListSection.Root header={t.notes} footer={isFoldable ? undefined : t.nonFoldableBook}>
                {notes.map((note) => (
                  <ListRow.Root
                    key={note.key}
                    itemKey={note.key}
                    label={note.title}
                    description={note.body}
                    accessory="chevron"
                    onPress={() => setSelected(note.key)}
                  />
                ))}
              </ListSection.Root>
            </ScrollViewContent>
          </ScrollView>
        </FoldSafeContainer>
      </FoldAwareSplit.Primary>
      <FoldAwareSplit.Secondary label={t.noteDetail}>
        <FoldSafeContainer pane="none">
          <NoteDetail noteKey={selected} onBack={() => setSelected(undefined)} />
        </FoldSafeContainer>
      </FoldAwareSplit.Secondary>
    </FoldAwareSplit.Root>
  );
}

function NoteDetailBody({
  noteKey,
  onBack,
}: {
  noteKey: string | undefined;
  onBack?: () => void;
}) {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const note = notes.find((candidate) => candidate.key === noteKey);
  return (
    <ScrollView layout={{ flex: 1 }}>
      <ScrollViewContent
        layout={{
          paddingHorizontal: tokens.spacing.gutter,
          paddingVertical: tokens.spacing.lg,
          gap: tokens.spacing.md,
        }}
      >
        {onBack ? (
          <Button.Root label={t.back} variant="secondary" onPress={onBack} />
        ) : null}
        {note ? (
          <>
            <Text {...textStyle(tokens, "title2")}>{note.title}</Text>
            <Text {...textStyle(tokens, "body")}>{note.body}</Text>
          </>
        ) : (
          <Text {...textStyle(tokens, "body", tokens.colors.muted)}>{t.selectNote}</Text>
        )}
      </ScrollViewContent>
    </ScrollView>
  );
}

function NoteDetail({ noteKey, onBack }: { noteKey: string | undefined; onBack: () => void }) {
  const split = useFoldSplit();
  // Collapsed to one pane, the detail needs its own way back to the list.
  return <NoteDetailBody noteKey={noteKey} onBack={split.mode === "single" ? onBack : undefined} />;
}

function TabletopSection() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [goal, setGoal] = useState(9000);
  const days = useMemo(() => t.days.split(","), [t.days]);
  const series = useMemo<ChartSeries[]>(
    () => [{ key: "steps", label: t.chart, values: steps }],
    [t.chart],
  );
  return (
    <FoldSafeContainer pane="none">
      <TabletopLayout.Root>
        <TabletopLayout.Content label={t.chart} layout={{ paddingHorizontal: tokens.spacing.gutter, paddingTop: tokens.spacing.sm }}>
          <LineChart.Root
            label={t.chart}
            summary={t.chartSummary}
            categories={days}
            series={series}
            variant="area"
            endDot
            layout={{ flex: 1 }}
          >
            <LineChart.Value />
            <LineChart.Plot />
            <LineChart.XAxis />
          </LineChart.Root>
        </TabletopLayout.Content>
        <TabletopLayout.Controls layout={{ paddingHorizontal: tokens.spacing.gutter }}>
          <TabletopControls goal={goal} setGoal={setGoal} />
        </TabletopLayout.Controls>
      </TabletopLayout.Root>
    </FoldSafeContainer>
  );
}

function TabletopControls({ goal, setGoal }: { goal: number; setGoal: (value: number) => void }) {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const folded = useTabletopFolded();
  const isFoldable = useWindowLayout((layout) => layout.isFoldable);
  return (
    <View layout={{ gap: tokens.spacing.md, paddingVertical: tokens.spacing.sm }}>
      <SegmentedControl.Root label={t.range} defaultValue="week">
        <SegmentedControl.Segment value="week" label={t.week} />
        <SegmentedControl.Segment value="month" label={t.month} />
      </SegmentedControl.Root>
      <Slider.Root
        label={t.goal}
        value={goal}
        min={4000}
        max={15000}
        step={500}
        formatValue={(value) => format(t.steps, { value })}
        onValueChange={setGoal}
      />
      <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
        {folded ? t.tabletopHint : isFoldable ? t.flatHint : t.nonFoldableTabletop}
      </Text>
    </View>
  );
}

type SplitRoutes = { Notes: undefined; Note: { key: string } };
const Split = createSplitNavigator<SplitRoutes>();

/** NitroUI 0.3.0's split navigator with its column divider on the fold. */
function SplitSection() {
  const t = useStrings(strings);
  const sidebarWidth = useFoldSidebarWidth();
  // The navigator mounts its placeholder outside FoldAwareSplit's context.
  return (
    <Split.Navigator
      sidebarWidth={sidebarWidth}
      minimumSidebarWidth={sidebarWidth}
      placeholder={<NoteDetailBody noteKey={undefined} />}
    >
      <Split.Screen
        name="Notes"
        component={SplitNotes}
        options={{ title: t.notes, headerShown: false }}
      />
      <Split.Screen name="Note" component={SplitNote} options={{ title: t.noteDetail }} />
    </Split.Navigator>
  );
}

function SplitNotes() {
  const t = useStrings(strings);
  const isFoldable = useWindowLayout((layout) => layout.isFoldable);
  const navigation = useNavigation<SplitNavigationProp<SplitRoutes, "Notes">>();
  return (
    <ScrollView layout={{ flex: 1 }}>
      <ScrollViewContent>
        <ListSection.Root header={t.notes} footer={isFoldable ? undefined : t.nonFoldableSplit}>
          {notes.map((note) => (
            <ListRow.Root
              key={note.key}
              itemKey={note.key}
              label={note.title}
              description={note.body}
              accessory="chevron"
              onPress={() => navigation.navigate("Note", { key: note.key })}
            />
          ))}
        </ListSection.Root>
      </ScrollViewContent>
    </ScrollView>
  );
}

function SplitNote() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const route = useRoute();
  const key = (route.params as SplitRoutes["Note"] | undefined)?.key;
  const note = notes.find((candidate) => candidate.key === key);
  return (
    <ScrollView layout={{ flex: 1 }}>
      <ScrollViewContent
        layout={{ paddingHorizontal: tokens.spacing.gutter, paddingVertical: tokens.spacing.lg, gap: tokens.spacing.md }}
      >
        <Text {...textStyle(tokens, "title2")}>{note?.title ?? t.noteDetail}</Text>
        <Text {...textStyle(tokens, "body")}>{note?.body ?? t.selectNote}</Text>
      </ScrollViewContent>
    </ScrollView>
  );
}
