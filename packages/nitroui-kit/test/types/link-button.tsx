import { LinkButton, linkButtonPrimitive, useLinkButtonPart, type LinkButtonProps } from "../../src/components/link-button";

const styles = {
  label: ({ tokens, size }) => ({ text: { color: tokens.colors.link, fontSize: size === "lg" ? 20 : 15 } }),
} satisfies LinkButtonProps["styles"];

<LinkButton.Root label="Terms of Service" href="https://example.com/terms" />;
<LinkButton.Root label="Forgot password?" size="sm" onPress={() => {}} />;
<LinkButton.Root
  label="Docs"
  href="https://example.com/docs"
  agentDescription="Documentation"
  external={false}
  styles={styles}
  onPress={(details) => details.preventDefault()}
  onOpenError={(error) => String(error)}
/>;
<LinkButton.Root label="Release notes" href="https://example.com/notes">
  <LinkButton.Label>Release notes</LinkButton.Label>
  <LinkButton.Icon symbol="arrow.up.forward.square" />
</LinkButton.Root>;

// @ts-expect-error A link needs a destination or an action.
<LinkButton.Root label="Nowhere" />;
// @ts-expect-error A link needs a spoken name.
<LinkButton.Root href="https://example.com" />;
// @ts-expect-error Links have sizes sm, md and lg.
<LinkButton.Root label="Terms" href="https://example.com" size="xl" />;
// @ts-expect-error Destinations are URL strings.
<LinkButton.Root label="Terms" href={new URL("https://example.com")} />;
// @ts-expect-error The agent description is public text.
<LinkButton.Root label="Terms" href="https://example.com" agentDescription={true} />;

function CustomPart() {
  useLinkButtonPart({ part: "icon" }, "label");
  // @ts-expect-error Another family's part cannot attach.
  useLinkButtonPart({ part: "busyIndicator" }, "label");
}

const api = linkButtonPrimitive.createApi();
api.current?.press("agent");
// @ts-expect-error The controller takes an action source.
api.current?.press("touch");

// @ts-expect-error The link treatment is fixed by the component.
<LinkButton.Root label="Terms" href="https://example.com" variant="plain" />;
