import { useEffect, useState } from "react";
import { View } from "nitro-ui-renderer";
import { automation, launch } from "../launch";
import { settings } from "../settings";
import { activeRegistry } from "./registry-holder";
import { stepDuration, type TourScript, type TourStep } from "./types";

export interface TourNavigation {
  navigate(name: string, params?: object): void;
  goBack(): void;
}

const MARKER_COLOR = "#FF00FF";
const sleep = (seconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));

async function run(step: TourStep, navigation: TourNavigation, strict: boolean) {
  switch (step.type) {
    case "open":
      navigation.navigate("Components", {
        screen: "Component",
        params: { slug: step.slug },
        initial: false,
      });
      break;
    case "back":
      navigation.goBack();
      break;
    case "tab":
      navigation.navigate(step.name);
      break;
    case "scroll":
      automation.scrollBy(step.by, step.seconds);
      break;
    case "scrollTop":
      automation.scrollToTop(step.seconds);
      break;
    case "scheme":
      settings.setScheme(step.value);
      break;
    case "glass":
      settings.setGlass(step.value);
      break;
    case "act": {
      const registry = activeRegistry.get();
      const entry = registry
        ?.query(step.query)
        .find((candidate) => candidate.actions.some(({ name }) => name === step.action));
      const [result] =
        registry && entry
          ? await registry.act({
              steps: [{ ref: entry.ref, action: step.action, args: step.args }],
            })
          : [];
      if (strict && result?.status !== "accepted" && result?.status !== "requested") {
        throw new Error(
          `${step.action} ${JSON.stringify(step.query)}: ${result?.status ?? "missing control"}`,
        );
      }
      break;
    }
    case "type":
      for (const character of step.sample) {
        if (!automation.typeCharacter(character)) throw new Error("Missing focused editor");
        await sleep(step.seconds / step.sample.length);
      }
      return;
    case "activate":
      if (!automation.activate(step.name)) throw new Error(`Missing accessibility action: ${step.name}`);
      break;
    case "expandSheet":
      if (!automation.expandSheet()) throw new Error("Missing native sheet");
      break;
    case "marker":
    case "wait":
      break;
  }
  await sleep(stepDuration(step));
}

/**
 * Plays a recording script. Magenta marker frames at the start and the end let post-production
 * find the exact timeline in the screen recording.
 */
export function TourRunner({
  script,
  navigation,
}: {
  script: TourScript;
  navigation: () => TourNavigation | null;
}) {
  const [marker, setMarker] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      automation.recordStatus("pending");
      await sleep(launch.tour === "sweep" ? 1.2 : 2.5);
      for (const step of script) {
        const current = navigation();
        if (cancelled) return;
        if (!current) throw new Error("Missing tour navigator");
        if (step.type === "marker") setMarker(true);
        await run(
          step,
          current,
          launch.tour === "interaction" ||
            launch.tour === "sweep" ||
            launch.tour === "fernway" ||
            !!launch.tour?.startsWith("preview-"),
        );
        if (step.type === "marker") setMarker(false);
      }
      if (!cancelled) automation.recordStatus("complete");
    })().catch((error) => automation.recordStatus(String(error)));
    return () => {
      cancelled = true;
    };
  }, [script, navigation]);

  if (!marker) return null;
  return (
    <View
      layout={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      style={{ background: MARKER_COLOR }}
    />
  );
}
