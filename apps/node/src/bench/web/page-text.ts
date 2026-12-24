import { isSecret, withoutSecrets } from "@veynode/protocol";
import { plainText } from "@veynode/protocol/printed";

/** What a screen reader would be told of a thing in the page: `Accessibility.getFullAXTree`. */
export type Node = {
  nodeId: string;
  parentId?: string;
  childIds?: string[];
  /** It says nothing by itself. What is in it may. */
  ignored: boolean;
  role?: { value: string };
  name?: { value?: string };
  value?: { value?: string | number };
  properties?: {
    name: string;
    value: { value?: string | number | boolean; relatedNodes?: { backendDOMNodeId: number }[] };
  }[];
  /** Which element it is. */
  backendDOMNodeId?: number;
};
/** A page, or a frame in one. A frame of another site has no nodes: it is left out. */
export type Framed = { url: string; nodes: Node[] | undefined };

/** Each has a line of its own, with its name, its value and how it stands. What is in it is its name. */
const CONTROLS = new Set([
  ...["button", "textbox", "searchbox", "checkbox", "radio", "switch", "combobox", "slider", "spinbutton"],
  ...["progressbar", "meter", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "treeitem"],
  ...["DisclosureTriangle", "ColorWell", "Date", "DateTime", "InputTime", "image", "Canvas"],
]);
/** These are only to be seen. What else is told in a line of its own can be acted on, and has a mark for that. */
const SHOWN = new Set(["progressbar", "meter", "image"]);
/** What is around others is told where the page has given it a name. */
const AROUND = new Set([
  ...["navigation", "region", "dialog", "alertdialog", "alert", "group", "form", "toolbar", "menu", "menubar"],
  ...["tablist", "tabpanel", "radiogroup", "listbox", "tree", "grid", "table", "complementary", "search", "article"],
]);
/** These also without one. */
const ALWAYS = new Set(["dialog", "alertdialog", "alert"]);
/** What is in these goes on in the line they are in. */
const INLINE = new Set([
  ...["emphasis", "strong", "code", "mark", "time", "subscript", "superscript", "insertion", "deletion", "Abbr"],
  ...["LabelText", "Ruby"],
]);
const CALLED: Record<string, string> = {
  ...{ DisclosureTriangle: "summary", InputTime: "time", ColorWell: "color", Canvas: "canvas" },
};

const MOST_IN_LINE = 1_000;
const MOST_OPTIONS = 12;
/** What is shorter signs nobody in, and is in many a word. */
const LEAST_SECRET = 4;

/** The browser's own number of an element is its mark. In one program of a browser no two elements ever have the same. */
const markOf = (element: number): string => `e${element}`;
export const elementOf = (mark: string): number => Number(mark.slice(1));
/** What a role is called here. */
export const roleName = (role: string): string => CALLED[role] ?? role;

const roleOf = (node: Node) => (node.ignored ? "none" : (node.role?.value ?? "none"));
const wordsOf = (node: Node) => (node.name?.value ?? "").replace(/\s+/g, " ").trim();
const propertyOf = (node: Node, name: string) => node.properties?.find((one) => one.name === name)?.value;
const marked = ({ backendDOMNodeId: id }: Node) => (id === undefined ? "" : `[${markOf(id)}]`);
const indented = (lines: string[]) => lines.map((line) => `  ${line}`);
/** Something can be written in it, whatever the page says that it is. */
const isField = (node: Node) =>
  node.value !== undefined && (CONTROLS.has(roleOf(node)) || propertyOf(node, "editable") !== undefined);

/** The elements whose attributes say whether their value may be told. */
export const fieldsIn = (nodes: Node[]): number[] =>
  nodes.flatMap((node) => (isField(node) ? (node.backendDOMNodeId ?? []) : []));

/**
 * A page as lines: headings, texts, links with where they lead, fields with what is in them, and a mark behind all that
 * can be acted on. `frames`: by the element each is in. `attributes`: those of `fieldsIn`. The value of a field without
 * them is not told.
 */
export function textOf(
  { url, nodes = [] }: Framed,
  frames: Map<number, Framed>,
  attributes: Map<number, Record<string, string>>,
): string[] {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const hidden = new Set(
    nodes.filter(
      (node) =>
        isField(node) && node.value?.value && hidesValue(wordsOf(node), attributes.get(node.backendDOMNodeId ?? 0)),
    ),
  );
  const secrets = [...hidden].map((node) => String(node.value?.value)).filter((one) => one.length >= LEAST_SECRET);
  /** What a field is in, or is named by, can have what is written there in its name. */
  const nameOf = (node: Node) => secrets.reduce((name, secret) => name.replaceAll(secret, "(hidden)"), wordsOf(node));
  const inside = ({ childIds = [] }: Node) => childIds.flatMap((id) => byId.get(id) ?? []);
  /** The labels of the controls, which have that as their name. */
  const labels = new Set(
    nodes
      .filter((node) => CONTROLS.has(roleOf(node)))
      .flatMap((node) => propertyOf(node, "labelledby")?.relatedNodes?.map((one) => one.backendDOMNodeId) ?? []),
  );

  /** What goes on in the line. Undefined: it has lines of its own. */
  const inlineOf = (node: Node): string | undefined => {
    const role = roleOf(node);
    if (role === "StaticText") return node.name?.value ?? "";
    if (role === "LineBreak") return "\n";
    if (role === "ListMarker") return "";
    if (role === "link") return linkOf(node);
    if (!INLINE.has(role)) return undefined;
    const isLabel = labels.has(node.backendDOMNodeId ?? 0);
    const parts = inside(node).map((one) => (isLabel && roleOf(one) === "StaticText" ? "" : inlineOf(one)));
    if (parts.includes(undefined)) return undefined;
    // It does not hold any more, such as the price of yesterday.
    return role === "deletion" ? `~~${parts.join("")}~~` : parts.join("");
  };

  const within = (node: Node): string[] => {
    const isLabel = labels.has(node.backendDOMNodeId ?? 0);
    const lines: string[] = [];
    let line = "";
    const end = () => {
      // Only code begins with more than one space.
      lines.push(...line.split("\n").map((one) => one.replace(/^ (?! )/, "").trimEnd()));
      line = "";
    };
    for (const one of inside(node)) {
      if (isLabel && roleOf(one) === "StaticText") continue;
      const inline = inlineOf(one);
      if (inline === undefined) {
        end();
        lines.push(...linesOf(one));
      } else line += /[)\]]$/.test(line) && inline.startsWith("[") ? ` ${inline}` : inline;
    }
    end();
    return lines.filter((one) => one.trim() !== "");
  };

  const linesOf = (node: Node): string[] => {
    const role = roleOf(node);
    if (CONTROLS.has(role) || hidden.has(node)) return controlOf(node);
    if (role === "heading") {
      const said = within(node).join(" ") || nameOf(node);
      return said ? [`${"#".repeat(Number(propertyOf(node, "level")?.value ?? 2))} ${said}`] : [];
    }
    if (role === "listitem") {
      const marker = inside(node).find((one) => roleOf(one) === "ListMarker");
      // In a text from right to left the point is before it.
      const [number] = /[\p{L}\p{N}]+(\.[\p{L}\p{N}]+)*/u.exec(marker ? nameOf(marker) : "") ?? [];
      const [first, ...more] = within(node);
      return first === undefined ? [] : [`${number ? `${number}.` : "-"} ${first}`, ...indented(more)];
    }
    if (role === "row") {
      const cells = inside(node).map((cell) => (inlineOf(cell) ?? linesOf(cell).join(" ")).trim());
      return cells.some(Boolean) ? [`| ${cells.join(" | ")} |`] : [];
    }
    if (role === "Iframe") {
      const frame = frames.get(node.backendDOMNodeId ?? 0);
      const name = nameOf(node) && ` ${JSON.stringify(nameOf(node))}`;
      const head = `frame${name}${frame ? ` (${shortUrl(frame.url)})` : ""}`;
      if (!frame?.nodes) return [`${head}: another site, left out`];
      return [head, ...indented(textOf(frame, frames, attributes))];
    }
    // One that is written in the page is told where it stands there.
    const name = AROUND.has(role) && !propertyOf(node, "labelledby") ? nameOf(node) : "";
    if (!name && !ALWAYS.has(role)) return within(node);
    return [name ? `${role} ${JSON.stringify(name)}` : role, ...indented(within(node))];
  };

  const controlOf = (node: Node): string[] => {
    const role = roleOf(node);
    const name = nameOf(node);
    // It may be there only to look nice.
    if (role === "image" && !name) return [];
    const value = node.value?.value ?? "";
    const isHidden = hidden.has(node);
    // Browsers have 0.4000000059604645 where a page says 0.4.
    const said = typeof value === "string" ? JSON.stringify(value) : Number(value.toFixed(3));
    const words = [
      CONTROLS.has(role) ? roleName(role) : "textbox",
      name && JSON.stringify(name),
      !SHOWN.has(role) && marked(node),
      value !== "" && `= ${isHidden ? "(hidden)" : said}`,
      !isHidden && optionsOf(node),
      statesOf(node),
    ];
    return [words.filter(Boolean).join(" ")];
  };

  /** Of a list that opens, which nobody sees yet. */
  const optionsOf = (node: Node): string => {
    const all = (one: Node): string[] => (roleOf(one) === "option" ? [nameOf(one)] : inside(one).flatMap(all));
    const names = inside(node)
      .filter((one) => roleOf(one) === "MenuListPopup")
      .flatMap(all);
    const more = names.length > MOST_OPTIONS ? [`… ${names.length - MOST_OPTIONS} more`] : [];
    return names.length > 0 ? `(${[...names.slice(0, MOST_OPTIONS), ...more].join(", ")})` : "";
  };

  const linkOf = (node: Node): string => {
    const to = String(propertyOf(node, "url")?.value ?? "");
    const link = `[${nameOf(node)}](${/^javascript:/i.test(to) ? "" : shortUrl(to)})`;
    return [link, marked(node), statesOf(node)].filter(Boolean).join(" ");
  };
  const shortUrl = (to: string): string => {
    const plain = withoutSecrets(to);
    const { origin } = new URL(url);
    return cut(origin !== "null" && plain.startsWith(`${origin}/`) ? plain.slice(origin.length) : plain);
  };

  const root = nodes.find(({ parentId }) => parentId === undefined);
  return root ? within(root).flatMap((line) => inPieces(plainText(line))) : [];
}

function statesOf(node: Node): string {
  const is = (name: string) => {
    const value = propertyOf(node, name)?.value;
    return value === undefined ? undefined : String(value);
  };
  const [checked, expanded, invalid] = [is("checked"), is("expanded"), is("invalid")];
  const states = [
    checked === "true" ? "checked" : checked === "mixed" && "partly checked",
    is("pressed") === "true" && "pressed",
    is("selected") === "true" && "selected",
    expanded === undefined ? "" : expanded === "true" ? "expanded" : "collapsed",
    is("disabled") === "true" && "disabled",
    is("required") === "true" && "required",
    invalid !== undefined && invalid !== "false" && "invalid",
  ].filter(Boolean);
  return states.length > 0 ? `[${states.join(", ")}]` : "";
}

/** What signs somebody in, or may. */
const hidesValue = (name: string, attributes: Record<string, string> | undefined): boolean =>
  attributes === undefined ||
  attributes.type === "password" ||
  /one-time-code|\bcc-/.test(attributes.autocomplete ?? "") ||
  // A person reads "API key", where a program writes api_key.
  [name.replaceAll(" ", "_"), attributes.name, attributes.id, attributes.autocomplete].some(
    (one) => one !== undefined && isSecret(one),
  );

/** The address of a picture may be the picture itself. */
const cut = (url: string) => (url.length > 300 ? `${url.slice(0, 300)}…` : url);

/** A line that never ends could not be told from its middle on. */
function inPieces(line: string): string[] {
  if (line.length <= MOST_IN_LINE) return [line];
  const space = line.lastIndexOf(" ", MOST_IN_LINE);
  const at = space > MOST_IN_LINE / 2 ? space : MOST_IN_LINE;
  return [line.slice(0, at), ...inPieces(line.slice(at).trimStart())];
}
