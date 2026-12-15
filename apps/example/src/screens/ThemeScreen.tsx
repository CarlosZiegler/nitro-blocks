import { useState } from "react";
import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Badge } from "nitro-blocks/badge";
import { Button } from "nitro-blocks/button";
import { Card } from "nitro-blocks/card";
import { LineChart, type ChartSeries } from "nitro-blocks/line-chart";
import { MaterialView } from "nitro-blocks/material";
import { SegmentedControl } from "nitro-blocks/segmented-control";
import { Text as KitText } from "nitro-blocks/text";
import { TextField, textFieldPrimitive } from "nitro-blocks/text-field";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { AppUpdatesRow } from "../AppUpdates";
import { observe } from "../crash-lab";
import { useOtaStatus } from "../ota";
import { releaseStrings } from "../release";
import { settings, useSettings } from "../settings";
import { Backdrop } from "../shell/Backdrop";
import { ControlBar } from "../shell/ControlBar";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { isThemePreset } from "../theme-presets";

const strings = defineStrings({
  en: {
    title: "Theme lab",
    presets: "Brand preset",
    slate: "Slate",
    fintech: "Fintech",
    editorial: "Editorial",
    account: "Savings overview",
    amount: "$4,820.00",
    gain: "+8.4%",
    trend: "Savings over six months",
    savings: "Savings",
    jan: "Jan",
    feb: "Feb",
    mar: "Mar",
    apr: "Apr",
    may: "May",
    jun: "Jun",
    nickname: "Account nickname",
    draft: "Weekend fund",
    saved: "Saved",
    save: "Save nickname",
    material: "Material sample",
    about: "About this build",
    aboutDescription: "Which JavaScript is running. A published update appears here after Restart now.",
    embedded: "{bundle} · embedded",
    update: "{bundle} · update {id}",
    updatesOff: "{bundle} · updates off",
    staged: "Staged: update {id}",
    runtime: "Runtime {fingerprint}",
    install: "Install {id}",
    diagnostics: "Diagnostics",
    diagnosticsDescription: "Choose whether to share app launch and crash reports with the app owner.",
    allowDiagnostics: "Allow sharing",
    declineDiagnostics: "Decline sharing",
  },
});

const copy = strings.en;
const months = [copy.jan, copy.feb, copy.mar, copy.apr, copy.may, copy.jun];
const deposits: readonly ChartSeries[] = [
  { key: "savings", label: copy.savings, values: [38, 40, 37, 45, 46, 52] },
];

export function ThemeScreen({ openUpdates }: { openUpdates(): void }) {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const { preset } = useSettings();
  const { top } = useSafeAreaInsets();
  return (
    <View layout={{ flex: 1, paddingTop: top }} style={{ background: tokens.colors.background }}>
      <DemoPage>
        <View layout={{ gap: tokens.spacing.md }}>
          <KitText heading variant="title2">{t.title}</KitText>
          <SegmentedControl.Root
            label={t.presets}
            value={preset}
            options={[
              { value: "slate", label: t.slate },
              { value: "fintech", label: t.fintech },
              { value: "editorial", label: t.editorial },
            ]}
            onValueChange={(value) => { if (isThemePreset(value)) settings.setPreset(value); }}
          />
          <ThemePreview />
        </View>
        <AboutBuild openUpdates={openUpdates} />
        {observe.isEnabled() ? <DiagnosticsConsent /> : null}
      </DemoPage>
      <ControlBar />
    </View>
  );
}

function DiagnosticsConsent() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [consent, setConsent] = useState(() => observe.getConsent());

  function choose(granted: boolean) {
    observe.setConsent(granted);
    setConsent(observe.getConsent());
  }

  return (
    <DemoSection title={t.diagnostics} description={t.diagnosticsDescription}>
      <View layout={{ flexDirection: "row", flexWrap: "wrap", gap: tokens.spacing.sm }}>
        <Button.Root label={t.allowDiagnostics} variant="secondary" disabled={consent === "granted"} onPress={() => choose(true)} />
        <Button.Root label={t.declineDiagnostics} variant="secondary" disabled={consent === "denied"} onPress={() => choose(false)} />
      </View>
    </DemoSection>
  );
}

/** The same live preview is mounted by the native theme harness. */
export function ThemePreview({ field }: { field?: ReturnType<typeof textFieldPrimitive.createApi> }) {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [saved, setSaved] = useState(false);
  return (
    <View layout={{ gap: tokens.spacing.md }}>
      <Card.Root>
        <Card.Title>{t.account}</Card.Title>
        <View layout={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: tokens.spacing.sm }}>
          <KitText variant="largeTitle">{t.amount}</KitText>
          <Badge.Root variant="soft" intent="success" label={t.gain} />
        </View>
        <LineChart.Root label={t.trend} categories={months} series={deposits} variant="area" size="sm">
          <LineChart.Plot />
          <LineChart.XAxis />
        </LineChart.Root>
      </Card.Root>
      <TextField.Root api={field} label={t.nickname} defaultValue={t.draft} onValueChange={() => setSaved(false)} />
      <Button.Root label={saved ? t.saved : t.save} onPress={() => setSaved(true)} />
      <Backdrop>
        <MaterialView layout={{ alignItems: "center", padding: tokens.spacing.md }} style={{ cornerRadius: tokens.radius.card }}>
          <Text {...textStyle(tokens, "callout")}>{t.material}</Text>
        </MaterialView>
      </Backdrop>
    </View>
  );
}

function AboutBuild({ openUpdates }: { openUpdates(): void }) {
  const t = useStrings(strings);
  const { bundle } = useStrings(releaseStrings);
  const { tokens } = useTheme();
  const status = useOtaStatus();
  const running = status.launchUpdateId
    ? format(t.update, { bundle, id: status.launchUpdateId })
    : format(status.enabled ? t.embedded : t.updatesOff, { bundle });
  const staged =
    status.stagedUpdateId && status.stagedUpdateId !== status.launchUpdateId
      ? status.stagedUpdateId
      : undefined;
  return (
    <DemoSection title={t.about} description={t.aboutDescription}>
      <AppUpdatesRow onPress={openUpdates} />
      <View layout={{ gap: tokens.spacing.xxs }}>
        <Text {...textStyle(tokens, "subheadline")}>{running}</Text>
        {staged ? (
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
            {format(t.staged, { id: staged })}
          </Text>
        ) : null}
        {status.runtimeFingerprint ? (
          <Text {...textStyle(tokens, "caption2", tokens.colors.muted)}>
            {format(t.runtime, { fingerprint: status.runtimeFingerprint.slice(0, 12) })}
          </Text>
        ) : null}
        {status.installId ? (
          <Text {...textStyle(tokens, "caption2", tokens.colors.muted)}>
            {format(t.install, { id: status.installId })}
          </Text>
        ) : null}
      </View>
    </DemoSection>
  );
}
