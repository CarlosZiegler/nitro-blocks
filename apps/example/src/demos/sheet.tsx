import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigation, useRoute, type StackNavigationProp } from "nitro-ui-navigation";
import { ScrollView, ScrollViewContent, Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Sheet, sheetPrimitive, sheetRouteOptions, type SheetPresentation } from "nitro-blocks/sheet";
import { textStyle, useTheme } from "nitro-blocks/theme";
import type { CatalogRoutes } from "../App";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Edit a draft's details in a sheet you can drag between half and full height.",
    detents: "Detents",
    detentsHint: "Open the same sheet at a fixed half or full height.",
    stepped: "Open resizable sheet", half: "Half height", full: "Full height",
    title: "Edit draft", body: "Review the draft details before you return to your work.",
    steppedHint: "Drag the sheet to move between its half and full detents.",
    close: "Close sheet",
    material: "Liquid Glass",
    controller: "Controller",
    open: "Open from controller",
    controlled: "Controlled",
    controlledHint: "The app owns whether the sheet is open.",
    visibility: "Presentation: {state}", shown: "open", hidden: "closed", disabled: "Sheet unavailable",
    states: "States",
    statesHint: "A disabled trigger does not open the sheet.",
  },
});
type Variant = SheetPresentation["variant"];
export type SheetDemoParams = { variant: Variant };

export function sheetDemoOptions({ variant }: SheetDemoParams) {
  return sheetRouteOptions(variant === "stepped" ? { variant, detents: [0.5, 1] } : { variant });
}

type DemoNavigation = StackNavigationProp<CatalogRoutes>;
type SheetDemoContext = {
  open: boolean;
  show(variant: Variant): void;
  setNavigation(navigation: DemoNavigation | undefined): void;
};
const DemoContext = createContext<SheetDemoContext | null>(null);

export function SheetDemoScope({ children }: { children: ReactNode }) {
  const t = useStrings(strings);
  const navigation = useRef<DemoNavigation | undefined>(undefined);
  const requestedVariant = useRef<Variant>("stepped");
  const [open, setOpen] = useState(false);
  const [variant, setVariant] = useState<Variant>("stepped");
  const [api] = useState(sheetPrimitive.createApi);
  const [bridge] = useState(() => ({
    open() {
      navigation.current?.navigate("SheetDemo", { variant: requestedVariant.current });
    },
    close() {
      const current = navigation.current;
      if (current?.getState().routes.at(-1)?.name === "SheetDemo") current.pop();
    },
  }));
  const show = useCallback((next: Variant) => {
    requestedVariant.current = next;
    setVariant(next);
    api.current?.open();
  }, [api]);
  const setNavigation = useCallback((value: DemoNavigation | undefined) => {
    navigation.current = value;
  }, []);
  const onValueChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) {
      requestedVariant.current = "stepped";
      setVariant("stepped");
    }
  }, []);
  const demo = useMemo(() => ({ open, show, setNavigation }), [open, show, setNavigation]);
  return (
    <DemoContext.Provider value={demo}>
      <Sheet.Root api={api} label={t.stepped} title={t.title} closeLabel={t.close} value={open} onValueChange={onValueChange} variant={variant} route={bridge}>
        {children}
      </Sheet.Root>
    </DemoContext.Provider>
  );
}

const inactiveRoute = { open() {}, close() {} };

export default function SheetDemo() {
  const t = useStrings(strings);
  const navigation = useNavigation<DemoNavigation>();
  const { tokens } = useTheme();
  const demo = useContext(DemoContext)!;
  const { setNavigation } = demo;
  useLayoutEffect(() => {
    setNavigation(navigation);
    return () => setNavigation(undefined);
  }, [setNavigation, navigation]);
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <Sheet.Trigger />
      </DemoSection>
      <DemoSection title={t.detents} description={t.detentsHint}>
        <DemoRow>
          <Button.Root label={t.half} variant="secondary" onPress={() => demo.show("half")} />
          <Button.Root label={t.full} variant="secondary" onPress={() => demo.show("full")} />
        </DemoRow>
      </DemoSection>
      <DemoSection title={t.states} description={t.statesHint}>
        <Sheet.Root label={t.disabled} title={t.title} closeLabel={t.close} disabled route={inactiveRoute}>
          <Sheet.Trigger />
        </Sheet.Root>
      </DemoSection>
      <DemoSection title={t.material} backdrop>
        <Sheet.Trigger />
      </DemoSection>
      <DemoSection title={t.controlled} description={t.controlledHint}>
        <Sheet.Trigger />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.visibility, { state: demo.open ? t.shown : t.hidden })}</Text>
      </DemoSection>
      <DemoSection title={t.controller}>
        <Button.Root label={t.open} variant="secondary" onPress={() => demo.show("stepped")} />
      </DemoSection>
    </DemoPage>
  );
}

export function SheetRouteContent() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const route = useRoute() as { params?: SheetDemoParams };
  return (
    <Sheet.Content>
      <Sheet.Handle />
      <Sheet.Title />
      <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
        <ScrollViewContent layout={{ gap: tokens.spacing.sm }}>
          <Text {...textStyle(tokens, "body", tokens.colors.overlayForeground)}>{t.body}</Text>
          {route.params?.variant === "stepped" && <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{t.steppedHint}</Text>}
        </ScrollViewContent>
      </ScrollView>
      <Sheet.Footer>
        <Sheet.Close />
      </Sheet.Footer>
      {bottom > 0 && <View layout={{ height: bottom }} />}
    </Sheet.Content>
  );
}
