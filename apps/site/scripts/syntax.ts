type ThemeRule = {
  scope: string | string[];
  settings: { foreground?: string; fontStyle?: string };
};

function theme(
  name: string,
  type: "light" | "dark",
  palette: {
    background: string;
    foreground: string;
    comment: string;
    keyword: string;
    string: string;
    number: string;
    fn: string;
    type: string;
    tag: string;
    attribute: string;
    punctuation: string;
    property: string;
  },
) {
  const rules: ThemeRule[] = [
    {
      scope: ["comment", "punctuation.definition.comment"],
      settings: { foreground: palette.comment, fontStyle: "italic" },
    },
    {
      scope: [
        "keyword",
        "storage",
        "storage.type",
        "keyword.operator.new",
        "keyword.control",
        "variable.language",
      ],
      settings: { foreground: palette.keyword },
    },
    { scope: ["keyword.operator"], settings: { foreground: palette.punctuation } },
    {
      scope: ["string", "string.template", "punctuation.definition.string"],
      settings: { foreground: palette.string },
    },
    {
      scope: ["constant.numeric", "constant.language", "constant.character"],
      settings: { foreground: palette.number },
    },
    {
      scope: [
        "entity.name.function",
        "support.function",
        "meta.function-call entity.name.function",
      ],
      settings: { foreground: palette.fn },
    },
    {
      scope: [
        "entity.name.type",
        "support.type",
        "support.class",
        "entity.name.class",
        "entity.other.inherited-class",
        "support.type.primitive",
      ],
      settings: { foreground: palette.type },
    },
    {
      scope: ["entity.name.tag", "support.class.component"],
      settings: { foreground: palette.tag },
    },
    {
      scope: ["entity.other.attribute-name"],
      settings: { foreground: palette.attribute, fontStyle: "italic" },
    },
    {
      scope: [
        "variable.other.property",
        "variable.other.object.property",
        "meta.object-literal.key",
        "support.type.property-name",
      ],
      settings: { foreground: palette.property },
    },
    {
      scope: ["punctuation", "meta.brace", "punctuation.separator", "punctuation.terminator"],
      settings: { foreground: palette.punctuation },
    },
    {
      scope: ["variable", "variable.other.readwrite", "meta.definition.variable"],
      settings: { foreground: palette.foreground },
    },
    { scope: ["markup.heading"], settings: { foreground: palette.keyword, fontStyle: "bold" } },
    { scope: ["markup.inline.raw"], settings: { foreground: palette.string } },
    { scope: ["string.unquoted", "support.constant"], settings: { foreground: palette.string } },
  ];
  return {
    name,
    type,
    colors: { "editor.background": palette.background, "editor.foreground": palette.foreground },
    settings: [
      { settings: { background: palette.background, foreground: palette.foreground } },
      ...rules,
    ],
    tokenColors: rules,
  };
}

export const light = theme("site-light", "light", {
  background: "#f3f3f3",
  foreground: "#262626",
  comment: "#606060",
  keyword: "#a83b08",
  string: "#285f45",
  number: "#8c420b",
  fn: "#673b82",
  type: "#175c6c",
  tag: "#94380c",
  attribute: "#654618",
  punctuation: "#535353",
  property: "#373737",
});
export const dark = theme("site-dark", "dark", {
  background: "#1b1b1b",
  foreground: "#f4f4f4",
  comment: "#acacac",
  keyword: "#ff9b69",
  string: "#9bd5ae",
  number: "#ffb78d",
  fn: "#d7b4ee",
  type: "#9cd5e0",
  tag: "#ffa77a",
  attribute: "#ead0a4",
  punctuation: "#bebebe",
  property: "#e5e5e5",
});
