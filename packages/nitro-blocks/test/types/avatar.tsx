import type { ImageProps } from "nitro-ui-renderer";
import {
  Avatar,
  avatarPrimitive,
  useAvatarPart,
  type AvatarProps,
} from "../../src/components/avatar";

const api = avatarPrimitive.createApi();
declare const sampleImage: NonNullable<ImageProps["image"]>;

const customStyles = {
  root: ({ variant, size }) => ({
    style: { cornerRadius: variant === "circle" ? Number(size) / 2 : 10 },
  }),
  fallback: ({ tokens, state }) => ({
    style: { background: state.hasImage ? tokens.colors.surface : tokens.colors.surfaceElevated },
  }),
} satisfies AvatarProps["styles"];

<Avatar.Root name="Amara Linden" variant="rounded" size={64} api={api} styles={customStyles}>
  <Avatar.Fallback />
  <Avatar.Image />
</Avatar.Root>;

<Avatar.Root name="Amara Linden" size="xl" decorative />;
<Avatar.Root name="Amara Linden" size="sm" />;
<Avatar.Group max={3}>
  <Avatar.Root name="Amara Linden" />
  <Avatar.Root name="Gemma Holt" />
</Avatar.Group>;
<Avatar.Root name="Amara Linden" image={sampleImage} sourceKey="amara-photo" />;
<Avatar.Root name="Amara Linden">
  <Avatar.Fallback />
  <Avatar.Image image={sampleImage} sourceKey="amara-photo" />
</Avatar.Root>;

// @ts-expect-error Providing an image without a recycling sourceKey is rejected.
<Avatar.Root name="Ada" image={sampleImage} />;

// @ts-expect-error Providing an image override on Avatar.Image without sourceKey is rejected.
<Avatar.Image image={sampleImage} />;

// @ts-expect-error Avatar supports circle and rounded variants only.
<Avatar.Root name="Ada" variant="square" />;

// @ts-expect-error Avatar supports sm, md, lg, xl and the legacy 32, 40, 64 and 96 sizes.
<Avatar.Root name="Ada" size={48} />;

// @ts-expect-error Avatar has no xxl size.
<Avatar.Root name="Ada" size="xxl" />;

// @ts-expect-error Styles keys must be valid Avatar parts.
<Avatar.Root name="Ada" styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useAvatarPart({ part: "fallback" }, "fallback");
  // @ts-expect-error Another family's part cannot attach to Avatar.
  useAvatarPart({ part: "editor" }, "fallback");
}
