import { expect, test } from "bun:test";

import { fieldsIn, type Framed, type Node, textOf } from "./page-text";

type Tree = [
  role: string,
  more?: Partial<Node> & { said?: string; is?: Record<string, string | number | boolean> },
  ...Tree[],
];

let count = 0;
/** What a browser tells of these, one within the other. */
function nodesOf([role, { said, is = {}, ...more } = {}, ...inside]: Tree, parentId?: string): Node[] {
  const nodeId = String(++count);
  const children = inside.map((one) => nodesOf(one, nodeId));
  return [
    {
      ...{ nodeId, ignored: false, role: { value: role }, childIds: children.map(([first]) => first!.nodeId) },
      ...(parentId !== undefined && { parentId }),
      ...(said !== undefined && { name: { value: said } }),
      properties: Object.entries(is).map(([name, value]) => ({ name, value: { value } })),
      ...more,
    },
    ...children.flat(),
  ];
}
const url = "http://localhost:5173/shop";
const page = (...inside: Tree[]): Framed => ({ url, nodes: nodesOf(["RootWebArea", {}, ...inside]) });
const read = (framed: Framed, frames = new Map<number, Framed>(), attributes = new Map()) =>
  textOf(framed, frames, attributes);
const text = (said: string): Tree => ["StaticText", { said }];
const link = (said: string, to: string): Tree => ["link", { said, is: { url: to } }, text(said)];

test("a page is told in the lines it has, with where its links lead and how its controls stand", () => {
  const labelled = { name: "labelledby", value: { relatedNodes: [{ backendDOMNodeId: 7 }] } };
  const lines = read(
    page(
      ["heading", { said: "Dice", is: { level: 1 } }, text("Dice")],
      [
        "paragraph",
        {},
        text("See "),
        link("all", "http://localhost:5173/all?token=abc"),
        text(" or "),
        ["strong", {}, link("ours", "https://dice.example/")],
      ],
      [
        "list",
        {},
        ["listitem", {}, ["ListMarker", { said: "1. " }], text("One"), ["list", {}, ["listitem", {}, text("Within")]]],
      ],
      ["table", {}, ["row", {}, ["cell", {}, text("D6")], ["cell", {}, ["button", { said: "Add" }, text("Add")]]]],
      [
        "LabelText",
        { backendDOMNodeId: 7 },
        text("Gift"),
        ["checkbox", { said: "Gift", properties: [labelled, { name: "checked", value: { value: "true" } }] }],
      ],
      ["button", { said: "Save", is: { disabled: true } }, text("Save")],
      ["image", {}],
      ["image", { said: "A die" }],
      ["generic", { ignored: true }, ["code", {}, text("if (a)\n  roll();")]],
    ),
  );
  expect(lines).toEqual([
    "# Dice",
    "See [all](/all?token=hidden) or [ours](https://dice.example/)",
    "1. One",
    "  - Within",
    '| D6 | button "Add" |',
    'checkbox "Gift" [checked]',
    'button "Save" [disabled]',
    'image "A die"',
    "if (a)",
    "  roll();",
  ]);
});

test("the value of a field is told only when it is known to be no secret", () => {
  const field = (said: string, id: number): Tree => [
    "textbox",
    { said, value: { value: "abc" }, backendDOMNodeId: id },
  ];
  const framed = page(field("Name", 1), field("Word", 2), field("API key", 3), field("Digits", 4), field("Gone", 5));
  expect(fieldsIn(framed.nodes!)).toEqual([1, 2, 3, 4, 5]);
  const attributes = new Map<number, Record<string, string>>([
    [1, { type: "text", name: "name" }],
    [2, { type: "password" }],
    [3, { type: "text" }],
    [4, { autocomplete: "one-time-code" }],
  ]);
  expect(read(framed, new Map(), attributes).map((line) => line.split(" = ")[1])).toEqual([
    '"abc"',
    ...["(hidden)", "(hidden)", "(hidden)", "(hidden)"],
  ]);
});

test("what a secret field has in it is in no name either, whatever the page says that the field is", () => {
  const secret = { value: { value: "sk-123" }, backendDOMNodeId: 1 };
  const editable = [{ name: "editable", value: { value: "plaintext" } }];
  const attributes = new Map([[1, { name: "api_key" }]]);
  const lines = read(
    page(
      ["LabelText", {}, ["checkbox", { said: "Use sk-123 for all" }], ["textbox", secret]],
      ["cell", { ...secret, properties: editable }, ["generic", {}, text("sk-123")]],
      ["combobox", secret, ["MenuListPopup", {}, ["option", { said: "sk-123" }], ["option", { said: "sk-456" }]]],
    ),
    new Map(),
    attributes,
  );
  expect(lines).toEqual([
    'checkbox "Use (hidden) for all"',
    ...["textbox [e1] = (hidden)", "textbox [e1] = (hidden)", "combobox [e1] = (hidden)"],
  ]);
});

test("a list from right to left has its numbers, and what does not hold any more is marked", () => {
  const item = (marker: string, ...inside: Tree[]): Tree => [
    "listitem",
    {},
    ["ListMarker", { said: marker }],
    ...inside,
  ];
  expect(read(page(item(". 1", text("One")), item("• ", ["deletion", {}, text("19 EUR")], text(" 9 EUR"))))).toEqual([
    "1. One",
    "- ~~19 EUR~~ 9 EUR",
  ]);
});

test("a frame is told where it stands, and one of another site only named", () => {
  const frames = new Map<number, Framed>([
    [1, { url: "http://localhost:5173/inner", nodes: page(text("Within")).nodes }],
    [2, { url: "https://ads.example/?session=1", nodes: undefined }],
  ]);
  const framed = page(
    ["Iframe", { said: "Ours", backendDOMNodeId: 1 }],
    ["Iframe", { backendDOMNodeId: 2 }],
    text("End"),
  );
  expect(read(framed, frames)).toEqual([
    'frame "Ours" (/inner)',
    "  Within",
    "frame (https://ads.example/?session=hidden): another site, left out",
    "End",
  ]);
});

test("a line without an end comes in pieces, none of which is lost", () => {
  const long = "word ".repeat(700).trim();
  const lines = read(page(text(long)));
  expect(lines.every((line) => line.length <= 1000)).toBe(true);
  expect(lines.join(" ")).toBe(long);
});
