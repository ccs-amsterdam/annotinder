// The items of the guide's sample study (`sampleStudy.ts`). Items without a
// name (coder blocks, unit loops, layouts, branches) get a fixed `_key`, so a step can
// select them; `stripKeys` takes these out where a design is checked.

export const AGE = {
  type: "question",
  name: "age",
  variable: { type: "numeric", question: "How old are you?" },
};

const TOPIC_OPTIONS = [
  { value: "politics", label: "Politics" },
  { value: "economy", label: "Economy" },
  { value: "health", label: "Health" },
  { value: "other", label: "Other" },
];

export const TOPIC = {
  type: "question",
  name: "topic",
  variable: { type: "nominal", question: "What is this headline about?", options: TOPIC_OPTIONS },
};

/** The topic question, with a comment field for coders. */
export const TOPIC_WITH_COMMENTS = { ...TOPIC, comments: true };

/** The coder block: the questions about the coder, before the loop. */
export const block = (...children: object[]) => ({ type: "coder_block", _key: "coder", children });

/** A layout: the headline as a heading, and the body. */
export const layout = (key: string, template: string, extra: object = {}) => ({
  type: "layout",
  _key: key,
  label: "Headline",
  template,
  ...extra,
});

const HEADLINE_LAYOUT = layout("layout", "# $unit.headline\n\n$unit.body");

/** The unit loop: its items after the layout (a layout first, unless `items` has its own). */
export const loop = (...items: object[]) => ({
  type: "unit_loop",
  id: "loop_1",
  label: "Headlines",
  units: {},
  _key: "loop",
  children: items.some((i) => (i as { type?: string }).type === "layout") ? items : [HEADLINE_LAYOUT, ...items],
});

const branch = (key: string, label: string, script: string, children: object[], elseChildren?: object[]) => ({
  type: "branch",
  _key: key,
  label,
  condition: { script },
  children,
  ...(elseChildren ? { elseChildren } : {}),
});

/** A question for older coders only. */
export const RETIRED = branch("older", "65 or older", "$var.age.value >= 65", [
  {
    type: "question",
    name: "retired",
    variable: { type: "confirm", question: "Are you retired?" },
  },
]);

/** Too young: the session ends right after the age question, back to the panel. */
export const SCREENING = branch("screening", "Too young", "$var.age.value < 18", [
  {
    type: "end",
    name: "too_young",
    outcome: "screenout",
    message: "Thank you! This study is for adults only.",
    redirectUrl: "https://panel.example/return?status=screenout&pid=$var.pid.value",
  },
]);

/** The panel's participant id, from the link. */
export const PID_PARAM = { name: "pid", description: "The panel's participant id" };

/** Coders see the headline only, or the headline and its body. */
export const VERSION = {
  type: "experiment",
  name: "version",
  variable: {
    type: "experiment",
    draw: "random",
    options: [{ value: "headline" }, { value: "full" }],
  },
};

/** In the loop: the layout depends on the coder's condition. */
export const VERSION_LAYOUTS = branch(
  "by-version",
  "Headline only",
  "$var.version.value === 'headline'",
  [layout("layout-short", "# $unit.headline")],
  [HEADLINE_LAYOUT],
);

/** A layout with more fields: the source and date, in a small line above. */
export const FIELDS_LAYOUT = layout("layout", "*$unit.source · $unit.date*\n\n# $unit.headline\n\n$unit.body");

/** The same layout, with words marked. */
export const HIGHLIGHT_LAYOUT = layout("layout", FIELDS_LAYOUT.template, {
  highlight: [
    { query: "minister* parliament government", color: "lightblue" },
    { query: '"voting age"', color: "khaki" },
  ],
});

/** A second layout for a later question: only the body. */
export const BODY_LAYOUT = layout("layout-body", "$unit.body");

/** Who is in the headline: words marked with a label. */
export const ACTORS = {
  type: "question",
  name: "actors",
  variable: {
    type: "span",
    question: "Select the people and organisations in the headline.",
    fields: ["headline"],
    options: [
      { value: "person", label: "Person", color: "royalblue" },
      { value: "organisation", label: "Organisation", color: "blueviolet" },
    ],
  },
};

/** The main actor, chosen from the spans the coder marked. */
export const MAIN_ACTOR = {
  type: "question",
  name: "main_actor",
  variable: {
    type: "nominal",
    question: "Who is the main actor?",
    options: [{ value: "none", label: "No one" }],
    optionsFrom: { from: "$var.actors", at: 0 },
  },
};

/** The plain headline layout, for span coding (a span question selects in a plain field). */
export const SPAN_LAYOUT = layout("layout", "$unit.headline");

/** A question about the body, asked after the body layout. */
export const TONE = {
  type: "question",
  name: "tone",
  variable: {
    type: "ordinal",
    question: "What is the tone of the article?",
    options: [
      { value: 1, label: "Negative" },
      { value: 2, label: "Neutral" },
      { value: 3, label: "Positive" },
    ],
  },
};
