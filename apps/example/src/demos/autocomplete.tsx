import { useMemo, useState } from "react";
import { Autocomplete, autocompletePrimitive, type AutocompleteItem } from "nitro-blocks/autocomplete";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "Choosing a city from suggestions grouped by country. Bern is unavailable.",
  variants: "Variants",
  variantsHint: "Several values: tags become chips, and you can add your own.",
  async: "Loaded as you type",
  asyncHint: "Suggestions come from a loader that can fail and retry.",
  free: "Free text",
  states: "States",
  statesHint: "A value that is not in the list, and a disabled field.",
  controlled: "Controlled",
  controller: "Controller",
  city: "City", search: "Search cities", clear: "Clear", loading: "Loading suggestions",
  empty: "No match", error: "Suggestions could not load", retry: "Try again", results: "{count} suggestions",
  oneResult: "1 suggestion", selected: "{label} selected", remove: "Remove {label}",
  person: "Assignee", people: "Search people", offline: "Fail the next search",
  tags: "Tags", destination: "Destination",
  freeHint: "Press return to use any place.", disabled: "Unavailable", invalid: "Choose a city from the list.",
  readout: "Value: {value}", none: "none", type: "Type “Zu”", open: "Show list",
  germany: "Germany", switzerland: "Switzerland", austria: "Austria", brazil: "Brazil",
  design: "Design", research: "Research", engineering: "Engineering", marketing: "Marketing", support: "Support",
} });

const people = ["Amara Linden", "Arlo Thorne", "Gemma Holt", "Kira Jensen", "Mara Hale", "Anya Ellis", "Dana Voss"];
const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(() => resolve(), ms); });

export default function AutocompleteDemo() {
  const s = useStrings(catalog);
  const [city, setCity] = useState<string | null>("zrh");
  const [tags, setTags] = useState<readonly string[]>(["design"]);
  const [failNext, setFailNext] = useState(false);
  const [api] = useState(autocompletePrimitive.createApi);
  const cities = useMemo<AutocompleteItem[]>(() => [
    { key: "ber", label: "Berlin", description: s.germany, section: s.germany },
    { key: "ham", label: "Hamburg", description: s.germany, section: s.germany },
    { key: "muc", label: "München", description: s.germany, section: s.germany },
    { key: "zrh", label: "Zürich", description: s.switzerland, section: s.switzerland },
    { key: "brn", label: "Bern", description: s.switzerland, section: s.switzerland, disabled: true },
    { key: "vie", label: "Wien", description: s.austria, section: s.austria },
    { key: "sao", label: "São Paulo", description: s.brazil, section: s.brazil },
  ], [s]);
  const tagItems = useMemo<AutocompleteItem[]>(() => [
    { key: "design", label: s.design }, { key: "research", label: s.research },
    { key: "engineering", label: s.engineering }, { key: "marketing", label: s.marketing }, { key: "support", label: s.support },
  ], [s]);
  const labels = {
    clearLabel: s.clear, loadingLabel: s.loading, emptyLabel: s.empty, errorLabel: s.error, retryLabel: s.retry,
    resultsLabel: (count: number) => (count === 1 ? s.oneResult : format(s.results, { count })),
    selectedLabel: (label: string) => format(s.selected, { label }),
  };
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <Autocomplete.Root {...labels} label={s.city} placeholder={s.search} items={cities} />
      </DemoSection>
      <DemoSection title={s.variants} description={s.variantsHint}>
        <Autocomplete.Root
          {...labels}
          multiple
          label={s.tags}
          items={tagItems}
          value={tags}
          onValueChange={setTags}
          minQueryLength={0}
          allowsCustomValue
          removeLabel={(label) => format(s.remove, { label })}
        />
      </DemoSection>
      <DemoSection title={s.async} description={s.asyncHint}>
        <Autocomplete.Root
          {...labels}
          label={s.person}
          placeholder={s.people}
          loadItems={async (query, { signal }) => {
            await wait(600);
            if (signal.aborted) return [];
            if (failNext) {
              setFailNext(false);
              throw new Error("offline");
            }
            const needle = query.toLowerCase();
            return people
              .filter((name) => name.toLowerCase().includes(needle))
              .map((name) => ({ key: name, label: name, icon: "person.fill" }));
          }}
        />
        <FormAction label={s.offline} onPress={() => setFailNext(true)} />
      </DemoSection>
      <DemoSection title={s.free}>
        <Autocomplete.Root {...labels} label={s.destination} hint={s.freeHint} items={cities} allowsCustomValue />
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <Autocomplete.Root {...labels} label={s.city} items={cities} error={s.invalid} defaultInputValue="Paris" />
        <Autocomplete.Root {...labels} label={s.disabled} items={cities} disabled defaultValue="ber" defaultInputValue="Berlin" />
      </DemoSection>
      <DemoSection title={s.controlled}>
        <Autocomplete.Root
          {...labels}
          label={s.city}
          items={cities}
          value={city}
          onValueChange={setCity}
          defaultInputValue="Zürich"
          api={api}
        />
        <FormReadout>{format(s.readout, { value: city ?? s.none })}</FormReadout>
      </DemoSection>
      <DemoSection title={s.controller}>
        <DemoRow>
          <FormAction label={s.type} onPress={() => { api.current?.focus(); api.current?.setInputValue("Zu"); }} />
          <FormAction label={s.open} onPress={() => { api.current?.focus(); api.current?.open(); }} />
          <FormAction label={s.clear} onPress={() => api.current?.clear()} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
