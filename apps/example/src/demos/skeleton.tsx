import { useEffect, useState } from "react";
import { Image, Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { AutoSkeleton, Skeleton, skeletonPrimitive } from "nitro-blocks/skeleton";
import { textStyle, useTheme } from "nitro-blocks/theme";
import meadow from "../assets/photos/meadow.jpg";
import { defineStrings, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    exampleTitle: "Example",
    exampleBody: "A feed while it loads. The rows share one opacity pulse.",
    feed: "Loading feed",
    loaded: "Library is ready",
    shimmerTitle: "Shimmer",
    shimmerBody: "The highlight sweep is still available when you ask for it.",
    compositionTitle: "Composition",
    compositionBody: "Build a custom placeholder from a circle, a line and a rectangle.",
    variantsTitle: "Variants",
    variantsBody: "Card and text placeholders. The text one has finished loading and shows its content.",
    card: "Loading card",
    article: "Loading article",
    articleBody: "A short note about the album.",
    groupTitle: "Group",
    groupBody: "One busy region for the whole block.",
    title: "Title",
    body: "Body",
    loadedTitle: "Morning coffee",
    loadedBody: "A quiet table by the window.",
    traceTitle: "Traced content",
    traceBody: "AutoSkeleton covers the real card. Text lines, the photo and the button become bones.",
    lateTitle: "Late content",
    lateBody: "A photo fills the rounded crop. The caption gets a bone when its text arrives.",
    lateLabel: "Loading photo caption",
    roundedCrop: "Loading rounded photo",
    lateCaption: "A walk through the meadow",
    loadCaption: "Load caption",
    resetCaption: "Reset caption",
    staticMotion: "Reduce Motion enabled",
    traceLabel: "Loading profile",
    name: "Ada Meadow",
    role: "Keeps the hillside garden.",
    follow: "Follow",
    note: "This note stays out of the trace.",
    controlledTitle: "Controlled",
    show: "Show content",
    hide: "Show placeholder",
    controllerTitle: "Controller",
    read: "Read state",
    loading: "Loading",
    ready: "Ready",
    missing: "No controller",
  },
});

export default function SkeletonDemo() {
  const copy = useStrings(strings);
  const { tokens, reducedMotion } = useTheme();
  const screen = launch.screen;
  const show = (name: string) =>
    !screen || screen === name || (name === "trace" && screen === "content");
  const [captionReady, setCaptionReady] = useState(false);
  useEffect(() => {
    if (screen !== "late") return;
    const timer = setTimeout(() => setCaptionReady(true), 5000);
    return () => clearTimeout(timer);
  }, [screen]);
  const [loading, setLoading] = useState(true);
  const [traced, setTraced] = useState(screen !== "content");
  const [api] = useState(() => skeletonPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);
  const title = textStyle(tokens, "headline", tokens.colors.foreground);
  const body = textStyle(tokens, "body", tokens.colors.foreground);

  return (
    <DemoPage>
      {show("pulse") ? <DemoSection title={copy.exampleTitle} description={copy.exampleBody}>
        <Skeleton.Root label={copy.feed} variant="row" count={2} loading>
          {null}
        </Skeleton.Root>
      </DemoSection> : null}

      {show("variants") ? <DemoSection title={copy.variantsTitle} description={copy.variantsBody}>
        <Skeleton.Root label={copy.card} variant="card" loading>
          {null}
        </Skeleton.Root>
        <Skeleton.Root label={copy.article} variant="text" count={3} loading={false}>
          <Text {...body}>{copy.articleBody}</Text>
        </Skeleton.Root>
      </DemoSection> : null}

      {show("composition") ? <DemoSection title={copy.compositionTitle} description={copy.compositionBody}>
        <DemoRow align="start">
          <Skeleton.Root label={copy.feed} loading>
            <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.md }}>
              <Skeleton.Circle size={44} />
              <View layout={{ width: 160, gap: tokens.spacing.xs }}>
                <Skeleton.Line width="80%" height={12} />
                <Skeleton.Rect width="100%" height={36} radius={8} />
              </View>
            </View>
          </Skeleton.Root>
        </DemoRow>
      </DemoSection> : null}

      {show("shimmer") ? <DemoSection title={copy.shimmerTitle} description={copy.shimmerBody}>
        <Skeleton.Root label={copy.feed} variant="row" count={2} animation="shimmer" loading>
          {null}
        </Skeleton.Root>
      </DemoSection> : null}

      {launch.present || show("group") ? <DemoSection featured title={copy.groupTitle} description={copy.groupBody}>
        {launch.present ? (
          <View layout={{ padding: tokens.spacing.lg, minHeight: 180, justifyContent: "center" }}
            style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card }}>
            <Skeleton.Group label={copy.feed} loading={loading} animation="shimmer" api={api}>
              <Skeleton.Root label={copy.traceLabel}>
                <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.md }}>
                  {loading ? (
                    <Skeleton.Circle size={76} />
                  ) : (
                    <Image image={meadow} resizeMode="cover" layout={{ width: 76, height: 76 }} style={{ cornerRadius: 38 }} />
                  )}
                  <View layout={{ flex: 1, gap: tokens.spacing.sm }}>
                    {loading ? (
                      <>
                        <Skeleton.Line width="78%" height={18} />
                        <Skeleton.Line width="100%" height={12} />
                        <Skeleton.Line width="58%" height={12} />
                      </>
                    ) : (
                      <>
                        <Text {...title}>{copy.name}</Text>
                        <Text {...body}>{copy.role}</Text>
                      </>
                    )}
                  </View>
                </View>
              </Skeleton.Root>
            </Skeleton.Group>
          </View>
        ) : (
          <Skeleton.Group label={copy.feed} loading={loading} api={api}>
            <Skeleton.Root label={copy.title} variant="text" count={1}>
              {loading ? null : <Text {...title}>{copy.loadedTitle}</Text>}
            </Skeleton.Root>
            <Skeleton.Root label={copy.body} variant="text" count={2}>
              {loading ? null : <Text {...body}>{copy.loadedBody}</Text>}
            </Skeleton.Root>
          </Skeleton.Group>
        )}
        <Button.Root
          label={loading ? copy.show : copy.hide}
          variant="secondary"
          onPress={() => setLoading((current) => !current)}
        />
      </DemoSection> : null}

      {show("trace") ? <DemoSection title={copy.traceTitle} description={copy.traceBody}>
        <AutoSkeleton label={copy.traceLabel} loading={traced}>
          <View
            layout={{ padding: tokens.spacing.lg, gap: tokens.spacing.md, borderWidth: 1 }}
            style={{
              background: tokens.colors.surface,
              borderColor: tokens.colors.separator,
              cornerRadius: tokens.radius.card,
              cornerCurve: "continuous",
            }}
          >
            <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.md }}>
              <Image
                image={meadow}
                resizeMode="cover"
                layout={{ width: 56, height: 56 }}
                style={{ cornerRadius: 28 }}
              />
              <View layout={{ flex: 1, gap: tokens.spacing.xs }}>
                <Text {...title}>{copy.name}</Text>
                <Text {...muted}>{copy.role}</Text>
              </View>
            </View>
            <Button.Root label={copy.follow} variant="primary" onPress={() => {}} />
            <AutoSkeleton.Ignore>
              <Text {...muted}>{copy.note}</Text>
            </AutoSkeleton.Ignore>
          </View>
        </AutoSkeleton>
        <Button.Root
          label={traced ? copy.show : copy.hide}
          variant="secondary"
          onPress={() => setTraced((current) => !current)}
        />
      </DemoSection> : null}

      {show("late") ? <DemoSection title={copy.lateTitle} description={copy.lateBody}>
        <AutoSkeleton label={copy.roundedCrop}>
          <View layout={{ width: 220, height: 128, overflow: "hidden" }}
            style={{ cornerRadius: tokens.radius.card, cornerCurve: "continuous" }}>
            <Image image={meadow} resizeMode="cover" layout={{ position: "absolute", left: 0, top: 0, width: 244, height: 148 }} />
          </View>
        </AutoSkeleton>
        <AutoSkeleton label={copy.lateLabel} layout={{ height: 28 }}>
          <Text {...title} layout={{ width: 280, height: 28 }}>{captionReady ? copy.lateCaption : ""}</Text>
        </AutoSkeleton>
        {reducedMotion ? <Text {...muted}>{copy.staticMotion}</Text> : null}
        {screen !== "late" ? <Button.Root
          label={captionReady ? copy.resetCaption : copy.loadCaption}
          variant="secondary"
          onPress={() => setCaptionReady((current) => !current)}
        /> : null}
      </DemoSection> : null}

      {show("controller") ? <DemoSection title={copy.controllerTitle}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(state ? (state.loading ? copy.loading : copy.ready) : copy.missing);
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection> : null}
    </DemoPage>
  );
}
