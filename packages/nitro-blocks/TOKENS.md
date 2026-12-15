# Theme tokens

Use `createTheme` from `nitro-blocks/theme` to set both palettes, typography and bundled font families, spacing, radii, density, shadows, motion, chart colors, materials and per-component part defaults. Pass the result to `<ThemeProvider scheme={scheme} theme={brand}>`. The built-in Slate, Fintech and Editorial presets are starting points with light and dark appearances. The original Ember preset and `createTokens` remain available. The [customization guide](https://nitroui.zietec.dev/docs/theming/) has a complete example. These tables show the Slate defaults.

| Color role | Light | Dark |
| --- | --- | --- |
| `background` | `#F5F6F8` | `#090A0C` |
| `foreground` | `#18181B` | `#F5F5F7` |
| `muted` | `#51535D` | `#B0B2BD` |
| `surface` | `#FFFFFF` | `#16171B` |
| `surfaceForeground` | `#18181B` | `#F5F5F7` |
| `surfaceSecondary` | `#F0F1F4` | `#202126` |
| `surfaceTertiary` | `#E5E7ED` | `#292B32` |
| `overlay` | `#FFFFFF` | `#24252B` |
| `overlayForeground` | `#18181B` | `#F5F5F7` |
| `default` | `#E8EAF0` | `#2A2C33` |
| `defaultForeground` | `#202128` | `#F5F5F7` |
| `accent` | `#0054C6` | `#76ADFF` |
| `accentForeground` | `#FFFFFF` | `#07162F` |
| `accentSoft` | `#E5EFFF` | `#112F57` |
| `accentSoftForeground` | `#003E99` | `#AFCDFF` |
| `success` | `#086946` | `#64DDA7` |
| `successForeground` | `#FFFFFF` | `#052719` |
| `successSoft` | `#DDF6EA` | `#102F24` |
| `successSoftForeground` | `#085338` | `#A3EECA` |
| `warning` | `#8D4900` | `#FBC15F` |
| `warningForeground` | `#FFFFFF` | `#281800` |
| `warningSoft` | `#FFF0CC` | `#372914` |
| `warningSoftForeground` | `#713900` | `#FFDA96` |
| `danger` | `#AE174B` | `#FF819E` |
| `dangerForeground` | `#FFFFFF` | `#360B18` |
| `dangerSoft` | `#FCE5EC` | `#421827` |
| `dangerSoftForeground` | `#8A123E` | `#FFADC0` |
| `fieldBackground` | `#FFFFFF` | `#1B1C21` |
| `fieldForeground` | `#18181B` | `#F5F5F7` |
| `fieldPlaceholder` | `#60636E` | `#A4A7B3` |
| `fieldBorder` | `#787B86` | `#7C808E` |
| `border` | `#787B86` | `#7C808E` |
| `separator` | `#797C87` | `#7C808E` |
| `focus` | `#0054C6` | `#82B6FF` |
| `link` | `#004CB7` | `#93BFFF` |
| `backdrop` | `#10132266` | `#000000A0` |

Use the matching foreground on each solid or soft intent fill. Fields use fieldForeground and fieldPlaceholder on fieldBackground. Neutral surfaces support foreground, muted, links and intent-colored text. Slate tests these text pairs at 4.5:1 and control borders, separators and focus rings at 3:1. The translucent backdrop dims modal surroundings.

## Motion

Durations are seconds, the unit of NitroUI's `View.animate`. Pick the token by what the motion is for. Reduced motion, from the system or from `ThemeProvider reducedMotion`, turns them into immediate changes through `motionDuration(theme, token)`.

| Token | Value | Use |
| --- | --- | --- |
| `duration.instant` | `0` | A highlight that appears at once. |
| `duration.pressIn` | `0.08` | The short press-in of a scaling control. The action never waits for it. |
| `duration.stateChange` | `0.15` | Color, focus, icon and highlight changes, e.g. a press highlight fading out. |
| `duration.exit` | `0.15` | A surface the kit draws leaving, e.g. a dismissed toast. |
| `duration.enter` | `0.25` | A surface the kit draws arriving, e.g. a new toast. |
| `duration.disclosure` | `0.25` | Reversible expansion: accordion body and chevron. |
| `duration.valueChange` | `0.22` | A confirmed value moving, e.g. a progress bar. |
| `duration.stagger` | `0.04` | Delay between a few decorative items. Cap the total near 0.16. |
| `duration.shimmerCycle` | `1.15` | One skeleton breath or sweep, shared by a `Skeleton.Group`. Pulse is the default; `animation="shimmer"` is the option. |
| `duration.reveal` | `0.9` | A chart drawing itself in once: a line tracing, bars growing, a ring sweeping. |
| `duration.fast` / `normal` / `slow` | `0.15` / `0.25` / `0.4` | The original scale. `stateChange` and `exit` default to `fast`, `enter` and `disclosure` to `normal`. |
| `spring.snappy` | `0.3`, damping `0.86` | Releases, indicators and repositioning. |
| `spring.smooth` | `0.45`, damping `1` | Larger moves without overshoot. |
| `spring.bouncy` | `0.5`, damping `0.68` | Optional emphasis only. |
| `easing.enter` / `exit` / `change` / `loop` | `easeOut` / `easeIn` / `easeInOut` / `linear` | Pass through `motionCurve(easing)` to get the `AnimationCurve`. |
| `pressedScale` | `0.97` | A pressed button, card or tile. |
| `pressedOpacity` | `0.7` | Share of the resting opacity a pressed element keeps when it dims. After resolution `opacity.pressed` has the same value; see below. |
| `highlightOpacity` | `0.12` | The foreground highlight over a pressed row or tile. |
| `enterOffset` | `8` | Points a surface travels while it enters. |

The pressed dim has one value. Older themes set it with `opacity.pressed`, while `motion.pressedOpacity` had to be present but went unread, so a theme resolves it like this (`resolvePressedOpacity`): `motion.pressedOpacity` wins when the theme sets it to its own value; otherwise `opacity.pressed` applies; otherwise the default `0.7`. A theme that sets `motion.pressedOpacity` to exactly `0.7` cannot be told apart from an older one and gets `opacity.pressed`. Both fields then carry the result, with or without Reduce Motion.

A theme written before the intent tokens keeps working, and still type-checks as `ThemeTokens`: in that type the intent durations, `easing`, `highlightOpacity` and `enterOffset` are optional. `ThemeProvider` fills the missing aliases from the theme's own `fast` and `normal` durations (`resolveThemeTokens`), so `useTokens()` and style callbacks receive a `ResolvedThemeTokens` with every field set. Platform presentations (sheets, alerts, menus, switches, the navigation stack) keep the system's own timing.

## Chart colors

`tokens.chart` colors data marks. A chart gives its series `series[0]`, `series[1]` and so on in order, unless a series sets its own `color`. Every Slate series color keeps 3:1 against `surface` and `background`.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `chart.series[0]` | `#0054C6` | `#76ADFF` | The first series. The same as `accent`. |
| `chart.series[1]` | `#0B7F62` | `#4FD1A5` | Second series. |
| `chart.series[2]` | `#C2410C` | `#FF9F6B` | Third series. |
| `chart.series[3]` | `#7C3AED` | `#B79BFF` | Fourth series. |
| `chart.series[4]` | `#BE185D` | `#FF86B0` | Fifth series. |
| `chart.series[5]` | `#8A6100` | `#F2C14E` | Sixth series. |
| `chart.positive` | `#086946` | `#64DDA7` | A gain or a rising live value. |
| `chart.negative` | `#AE174B` | `#FF819E` | A loss or a falling live value. |
| `chart.grid` | `#E5E7ED` | `#26282E` | Guide lines behind the marks. |
| `chart.axis` | `#51535D` | `#B0B2BD` | Tick labels. |
| `chart.crosshair` | `#51535D` | `#B0B2BD` | The scrub line. |
| `chart.track` | `#E8EAF0` | `#2A2C33` | The empty part of a ring and loading placeholders. |

Ember and themes written before `chart` derive it from their intents (`deriveChartTokens`). `createTheme` with a brand `accent` puts that accent first and keeps the other series from the base preset. Override `chart.series` to provide all six colors.

## Text size

The `text` roles (`largeTitle` … `caption2`) are Apple's text styles at the default size. On iOS, `ThemeProvider` follows the person's Dynamic Type setting live: it scales each role's `fontSize` and `lineHeight` together by that text style's own `UIFontMetrics` curve, so `useTheme().tokens.text` and `textStyle()` already hold the scaled values. Native editors, pickers, menus, segmented controls and radio groups scale their own font, so the kit hands them a size from the text roles back at the default size, and an explicit size (`fontSize: 17` in `styles`) as written, which the control then scales. On Android, text sizes are in sp, which already follow the font scale, so the tokens stay as written. Prefer the roles over fixed sizes, and give text containers a `minHeight` rather than a fixed `height`.
