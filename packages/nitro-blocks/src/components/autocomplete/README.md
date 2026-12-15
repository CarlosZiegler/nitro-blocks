# Autocomplete

A text field that suggests values as the person types: from a list the kit filters, or from a loader such as a server search. It chooses one value or many (shown as chips in the field), accepts free text when you allow it, and shows its suggestions in a floating list under the field, or above it when the keyboard leaves no room. Use `Select` when the person picks from a short fixed list without typing, and `SearchField` when the results fill the screen.

## Anatomy

```tsx
import { Autocomplete } from "nitro-blocks/autocomplete";

const cities = [{ key: "ber", label: "Berlin", description: "Germany" }];

export function Anatomy() {
  return (
    <Autocomplete.Root
      label="City"
      items={cities}
      clearLabel="Clear city"
      loadingLabel="Loading cities"
      emptyLabel="No city found"
      errorLabel="Cities could not load"
      resultsLabel={(count) => `${count} cities`}
    >
      <Autocomplete.Label />
      <Autocomplete.Field />
      <Autocomplete.Hint />
      <Autocomplete.Error />
    </Autocomplete.Root>
  );
}
```

| Part | Description |
| --- | --- |
| `Autocomplete.Root` | Owns the query, the suggestions, the selection, the list's visibility, the controller and the agent registration. Without children it renders the four parts below. |
| `Autocomplete.Label` | The visible name. The native editor speaks it. |
| `Autocomplete.Field` | The field chrome with the chips (multiple selection), the native editor and the clear button, and the floating list anchored to it. |
| `Autocomplete.Hint` | Helper text under the field. |
| `Autocomplete.Error` | The validation message, announced when it appears. |

The list's rows, section headings, status rows and chips are styled through the `list`, `section`, `sectionTitle`, `item`, `itemLabel`, `itemMatch`, `itemDescription`, `status`, `retry`, `tags` and `tag` parts.

## Usage

```tsx
import { useState } from "react";
import { Autocomplete, type AutocompleteItem } from "nitro-blocks/autocomplete";

const cities: AutocompleteItem[] = [
  { key: "ber", label: "Berlin", section: "Germany" },
  { key: "muc", label: "München", section: "Germany" },
  { key: "zrh", label: "Zürich", section: "Switzerland" },
];

export function CityField() {
  const [city, setCity] = useState<string | null>(null);
  return (
    <Autocomplete.Root
      label="City"
      placeholder="Search cities"
      items={cities}
      value={city}
      onValueChange={setCity}
      clearLabel="Clear city"
      loadingLabel="Loading cities"
      emptyLabel="No city found"
      errorLabel="Cities could not load"
      resultsLabel={(count) => (count === 1 ? "1 city" : `${count} cities`)}
      selectedLabel={(label) => `${label} selected`}
    />
  );
}
```

Typing "mun" finds "München" and "zur" finds "Zürich": matching ignores case and diacritics, ranks a match at the start of the label first, then at the start of a word, then inside a word, and the matched letters are drawn in bold.

### Loading suggestions

```tsx
import { Autocomplete, type AutocompleteItem } from "nitro-blocks/autocomplete";

async function searchPeople(query: string, signal: { aborted: boolean }): Promise<AutocompleteItem[]> {
  const response = await fetch(`https://example.com/people?q=${encodeURIComponent(query)}`, { signal: signal as never });
  if (!response.ok) throw new Error("Could not load people");
  const people = (await response.json()) as { id: string; name: string; team: string }[];
  return people.map((person) => ({ key: person.id, label: person.name, description: person.team }));
}

export function Assignee() {
  return (
    <Autocomplete.Root
      label="Assignee"
      loadItems={(query, { signal }) => searchPeople(query, signal)}
      debounce={300}
      minQueryLength={2}
      clearLabel="Clear assignee"
      loadingLabel="Searching people"
      emptyLabel="Nobody found"
      errorLabel="People could not load"
      retryLabel="Try again"
      resultsLabel={(count) => `${count} people`}
    />
  );
}
```

`loadItems` runs once typing pauses for `debounce` milliseconds (250 by default). Each new query aborts the previous request's `signal` (the runtime's `AbortSignal`, so `fetch` can take it), and an answer for a query the person already typed past is ignored. While the next query loads, the previous suggestions stay listed under a loading row. `createSuggestionLoader`, `matchItems`, `highlightSegments`, `groupSuggestions` and `foldText` are the pure building blocks, exported for tests and custom lists.

## Variants and sizes

`variant` is `outline` (default) or `filled`, and `size` is `sm`, `md` (default) or `lg`, as for `TextField`. `placement` is the preferred side of the field for the list (`bottom` by default); the list flips when the other side has more room, never grows past `maxListHeight` (320 points) or the room above the keyboard, and keeps its side while it shows unless that room collapses. `renderItem` draws a custom row.

## States

- **Loading, empty, error**: a loading row with the platform spinner (`loadingLabel`), the `emptyLabel` row when nothing matches, and the `errorLabel` row with a `retryLabel` button when the loader fails.
- **Sections**: items with a `section` are grouped under its heading.
- **Disabled items**: dimmed and refused; the return key skips them.
- **Strict or free**: by default the value is always a suggestion. When the field loses focus without a choice it shows the chosen label again, and the clear button clears the value. With `allowsCustomValue`, the return key commits the typed text through `onCustomValue` (single selection keeps it in the field; multiple selection adds it as a chip whose key is the text).
- **Multiple**: `multiple` keeps a list of keys, shows them as removable chips in the field (`removeLabel` names each remove button) and clears the query after each choice. Choosing a chosen suggestion again removes it.
- **Invalid and disabled**: `error`/`invalid` and `disabled` behave as on `TextField`.

## Controlled

```tsx
import { useState } from "react";
import { Autocomplete, type AutocompleteItem } from "nitro-blocks/autocomplete";

const tags: AutocompleteItem[] = [
  { key: "design", label: "Design" },
  { key: "research", label: "Research" },
];

export function Tags() {
  const [keys, setKeys] = useState<readonly string[]>(["design"]);
  const [query, setQuery] = useState("");
  return (
    <Autocomplete.Root
      multiple
      label="Tags"
      items={tags}
      value={keys}
      onValueChange={setKeys}
      inputValue={query}
      onInputValueChange={setQuery}
      allowsCustomValue
      removeLabel={(label) => `Remove ${label}`}
      clearLabel="Clear tags"
      loadingLabel="Loading tags"
      emptyLabel="No tag found"
      errorLabel="Tags could not load"
      resultsLabel={(count) => `${count} tags`}
    />
  );
}
```

`value`/`onValueChange` own the selection, `inputValue`/`onInputValueChange` the query and `open`/`onOpenChange` the list. `onOpenChange` receives `details.reason`: `input`, `focus`, `select`, `submit`, `blur`, `clear`, `overlay` (a press outside the list and the field) or `escape`. `selectedItems` supplies the labels of an initial `value` the loader has not returned yet.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | Visible and spoken name. |
| items | `readonly AutocompleteItem[]` | — | Suggestions the kit filters: key, label, description, section, icon, disabled, textValue. |
| loadItems | AutocompleteLoader | — | Loads suggestions for each query instead. |
| filter | AutocompleteFilter | contains | `contains`, `startsWith` or `none` for `items`. |
| debounce | number | 250 | Milliseconds `loadItems` waits for typing to pause. |
| minQueryLength | number | 1 | Characters before suggestions show; 0 lists them on focus. |
| multiple | boolean | false | Choose many values, shown as chips. |
| value / defaultValue | `string \| null` or `readonly string[]` | null or [] | Controlled or initial selection. |
| onValueChange | `(value, details: ActionDetails) => void` | — | Selection request and source. |
| selectedItems | `readonly AutocompleteItem[]` | — | Labels for keys the source has not returned yet. |
| allowsCustomValue | boolean | false | Accept text that matches no suggestion. |
| onCustomValue | `(text: string, details: ActionDetails) => void` | — | Free text the person commits; `preventDefault()` declines it. |
| inputValue / defaultInputValue | string | "" | Controlled or initial query. |
| onInputValueChange | `(text: string, details: ActionDetails) => void` | — | Query edit request. |
| open / defaultOpen | boolean | false | Controlled or initial list visibility. |
| onOpenChange | `(open: boolean, details: AutocompleteChangeDetails) => void` | — | List visibility request with its reason. |
| placeholder, hint, error, invalid, disabled | as `TextField` | — | Field text and states. |
| keyboard, contentType, autocapitalize, returnKey | as `TextField` | default, —, none, done | Native editor options. |
| clearLabel | string | required | Name of the clear button. |
| loadingLabel, emptyLabel, errorLabel | string | required | Status rows, also announced. |
| retryLabel | string | — | Adds a retry button after an error. |
| resultsLabel | `(count: number) => string` | required | Announced when suggestions arrive. |
| selectedLabel | `(label: string) => string` | — | Announced after a choice. |
| removeLabel | `(label: string) => string` | required with `multiple` | Name of a chip's remove button. |
| variant | AutocompleteVariant | outline | Field look. |
| size | AutocompleteSize | md | Field height and text size. |
| placement | `"top" \| "bottom"` | bottom | Preferred side for the list. |
| maxListHeight | number | 320 | Tallest list, in points. |
| renderItem | `(item, state) => ReactNode` | — | Custom row content. |
| styles | AutocompleteStyles | — | Part style resolvers. |
| api | `Controller<AutocompleteActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | default anatomy | Custom composition. |

### Label, Hint, Error

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | AutocompletePart | component part | Style part to resolve. |
| children | string | matching Root string | Override the text. |

### Field

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | AutocompletePart | field | Style part to resolve. |
| children | ReactNode | chips, editor and clear button | Custom field content. |

## Controller API

```tsx
import { useState } from "react";
import { Autocomplete, autocompletePrimitive } from "nitro-blocks/autocomplete";
import { Button } from "nitro-blocks/button";

export function Prefill() {
  const [api] = useState(autocompletePrimitive.createApi);
  return (
    <>
      <Autocomplete.Root
        api={api}
        label="City"
        items={[{ key: "ber", label: "Berlin" }]}
        clearLabel="Clear city"
        loadingLabel="Loading cities"
        emptyLabel="No city found"
        errorLabel="Cities could not load"
        resultsLabel={(count) => `${count} cities`}
      />
      <Button.Root label="Search Berlin" onPress={() => { api.current?.setInputValue("Ber"); }} />
    </>
  );
}
```

| Action | Signature | Result |
| --- | --- | --- |
| open | `(source?: ActionSource) => ChangeStatus` | Loads the current query and shows the list. |
| close | `(source?: ActionSource) => ChangeStatus` | Hides the list. |
| setInputValue | `(text: string, source?: ActionSource) => ChangeStatus` | Types a query. |
| select | `(key: string, source?: ActionSource) => ChangeStatus` | Chooses a listed, enabled suggestion. |
| remove | `(key: string, source?: ActionSource) => ChangeStatus` | Removes a chosen key. |
| clear | `(source?: ActionSource) => ChangeStatus` | Clears the query (and a strict single value). |
| focus / blur | `(source?: ActionSource) => ActionStatus` | Moves keyboard focus. |
| retry | `(source?: ActionSource) => ActionStatus` | Loads the query again after an error. |

## Styles

```tsx
import { Autocomplete } from "nitro-blocks/autocomplete";

<Autocomplete.Root
  label="City"
  items={[]}
  clearLabel="Clear city"
  loadingLabel="Loading cities"
  emptyLabel="No city found"
  errorLabel="Cities could not load"
  resultsLabel={(count) => `${count} cities`}
  styles={{ itemMatch: ({ tokens }) => ({ text: { color: tokens.colors.accent, fontWeight: "bold" } }) }}
/>;
```

Resolvers receive tokens, the variant, the size, and the `open`, `disabled`, `invalid`, `focused`, `empty`, `status` and `multiple` state fields. Custom parts inside `Autocomplete.Root` resolve their styles with `useAutocompletePart(props, "item")`.

## Motion

The list grows from the edge that faces the field: it fades in, scales from 0.96 and moves a few points away from the field on `motion.spring.snappy`, and leaves on a shorter, critically damped spring. Closing and reopening while it leaves reverses from where it is. It follows the field while the screen scrolls and moves when the keyboard appears, natively, without JavaScript frames. With Reduce Motion it only fades, and the loading spinner stands still.

## Accessibility

The field is the native editor, named by `label`, with the hint and error as its spoken hint. VoiceOver and TalkBack announce the number of suggestions (`resultsLabel`), the empty and error states once typing pauses, and the choice (`selectedLabel`). Suggestions are buttons with their label, description and selected state; section headings are headings. On Android the list follows the field in TalkBack's order; on iOS it sits right under the field for touch exploration. Escape and the VoiceOver escape gesture on the list close it, and so does a press outside it, which still reaches what was pressed. Chips have a 44 pt remove button with `removeLabel`. Every row keeps a 44 pt height and grows with Dynamic Type.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| setValue | Query string | Types a query; the listed suggestions become the control's options. |
| select | Suggestion key | Chooses a listed, enabled suggestion. |
| remove | Chosen key | Removes a choice. |
| clear | None | Clears the query. |
| focus | None | Focuses the field. |
| close | None | Hides the list. |
| retry | None | Only after an error. |

The agent sees the field with role `combobox`, the query (or the chosen labels with `multiple`) as its value, `busy` while loading and `selected` while the list shows. Agent and controller calls never vibrate.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | The kit's native line editor, and a floating layer above the window that tracks the field with a display link, reads the keyboard frame and flips above the field. | The kit's native line editor, and a layer in the activity's decor that reads the IME insets, follows the field on every pre-draw, and comes right after the field in TalkBack's traversal. |
| Verification | iOS harness and simulator screenshots. | Builds and runs on the Pixel 7a emulator. |
