import {
  Skeleton,
  skeletonPrimitive,
  useSkeletonPart,
  type SkeletonProps,
} from "../../src/components/skeleton";

const api = skeletonPrimitive.createApi();

const customStyles = {
  root: ({ tokens, variant }) => ({
    style: { background: variant === "card" ? tokens.colors.surfaceElevated : undefined },
  }),
  shape: ({ tokens, state }) => ({
    style: { background: state.reducedMotion ? tokens.colors.surface : tokens.colors.border },
  }),
} satisfies SkeletonProps["styles"];

<Skeleton.Root label="Loading devices" variant="row" count={2} api={api} styles={customStyles}>
  <Skeleton.Shape width={32} height={32} />
  <Skeleton.Circle size={40} />
  <Skeleton.Rect width="100%" height={12} />
  <Skeleton.Line width="60%" />
</Skeleton.Root>;

<Skeleton.Group label="Loading feed">
  <Skeleton.Root label="Row" variant="text" count={2} />
</Skeleton.Group>;

// @ts-expect-error Group uses layout directly and has no part styles.
<Skeleton.Group label="Loading feed" styles={customStyles} />;

// @ts-expect-error Skeleton supports row, card and text variants only.
<Skeleton.Root label="Loading" variant="avatar" />;

// @ts-expect-error Styles keys must be valid Skeleton parts.
<Skeleton.Root label="Loading" styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useSkeletonPart({ part: "line" }, "line");
  // @ts-expect-error Another family's part cannot attach to Skeleton.
  useSkeletonPart({ part: "editor" }, "line");
}
