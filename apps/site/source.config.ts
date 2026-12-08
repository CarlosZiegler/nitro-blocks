import { light, dark } from "./scripts/syntax";
import { defineConfig, defineDocs } from "fumadocs-mdx/config";
export const docs = defineDocs({ dir: ".generated/docs" });
export default defineConfig({
  mdxOptions: {
    remarkImageOptions: false,
    rehypeCodeOptions: { themes: { light, dark }, defaultColor: false },
  },
});
