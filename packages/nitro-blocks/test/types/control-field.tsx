import { ControlField, controlFieldPrimitive } from "../../src/components/control-field";

const api = controlFieldPrimitive.createApi();

<ControlField.Root label="Reminders" control={() => null} onPress={(details) => details.preventDefault()} />;

// @ts-expect-error Style keys match the named parts.
<ControlField.Root label="Name" control={() => null} styles={{ unknown: () => ({}) }} />;

// @ts-expect-error Variants are closed.
<ControlField.Root label="Name" control={() => null} variant="unsupported" />;

// @ts-expect-error Sizes are closed.
<ControlField.Root label="Name" control={() => null} size="xl" />;

// @ts-expect-error The target must expose a toggle or an increment.
<ControlField.Root label="Reminders" control={() => null} controlApi={{ current: { press: () => "accepted" } }} />;

// @ts-expect-error Press uses an action source.
api.current?.press(true);
