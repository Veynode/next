import { isSecret, withoutSecrets } from "./web";

/** A value of the page's own, as `Runtime` tells of it. */
export type RemoteValue = {
  type: string;
  subtype?: string;
  className?: string;
  value?: unknown;
  unserializableValue?: string;
  description?: string;
  preview?: Preview;
};
type Preview = {
  type: string;
  subtype?: string;
  description?: string;
  overflow: boolean;
  properties: { name: string; type: string; subtype?: string; value?: string; valuePreview?: Preview }[];
  entries?: { key?: Preview; value: Preview }[];
};

/** So much of what a page says is kept. */
export const MOST_TEXT = 20_000;
/** Of its end only so much that no half of an emoji is left, which strict readers of JSON refuse. */
export const beginning = (text: string, most: number): string => text.slice(0, most).replace(/[\ud800-\udbff]$/, "");
export const cut = (text: string, most: number): string => (text.length > most ? `${beginning(text, most)}\n…` : text);

const quoted = (text: string) => JSON.stringify(text);

const isFrame = (line: string) => /^\s*at /.test(line);
/** Without what the libraries did in between: that is most of it, and seldom what is wrong. */
function shortStack(stack: string): string {
  const lines = stack.replace(/\?[tv]=\w+(?=:\d)/g, "").split("\n");
  const own = lines.filter((line) => !isFrame(line) || !line.includes("node_modules"));
  return (own.some(isFrame) ? own : [...own, ...lines.filter(isFrame).slice(0, 3)]).join("\n");
}

function printPreview({ type, subtype, description = "", overflow, properties, entries }: Preview): string {
  if (type === "string") return quoted(description);
  if (type !== "object" || subtype === "null" || subtype === "node" || subtype === "date" || subtype === "regexp")
    return description;
  if (subtype === "error") return shortStack(description);
  const parts = entries
    ? entries.map(({ key, value }) => `${key ? `${printPreview(key)} => ` : ""}${printPreview(value)}`)
    : properties.map(({ name, type, value = "", valuePreview }) => {
        const said = valuePreview ? printPreview(valuePreview) : type === "string" ? quoted(value) : value || type;
        return subtype === "array" ? said : `${name}: ${said}`;
      });
  const inside = [...parts, ...(overflow ? ["…"] : [])].join(", ");
  if (subtype === "array") return `[${inside}]`;
  const name = description === "Object" ? "" : `${description} `;
  return `${name}{${inside && ` ${inside} `}}`;
}

/** As the console of a browser writes it. `bare`: a text as it is, and not as one in the code. */
export function print(value: RemoteValue, bare = false): string {
  const { type, subtype, description, preview, unserializableValue } = value;
  if (type === "string") return bare ? String(value.value) : quoted(String(value.value));
  if (type === "undefined") return "undefined";
  if (unserializableValue !== undefined) return unserializableValue;
  if (subtype !== "error" && preview) return printPreview(preview);
  if ("value" in value) return JSON.stringify(value.value) ?? "undefined";
  if (type === "function")
    return `ƒ ${(description ?? "")
      .split("\n", 1)[0]!
      .replace(/^function\s*/, "")
      .slice(0, 80)}`;
  return subtype === "error" ? shortStack(description ?? "Error") : (description ?? type);
}

/** What a call of `console` says, with what `%s` and the like stand for. */
export function printAll([first, ...rest]: RemoteValue[]): string {
  if (!first) return "";
  if (first.type !== "string") return [first, ...rest].map((value) => print(value, true)).join(" ");
  const left = [...rest];
  const text = String(first.value).replace(/%([sdifoOc%])/g, (all, kind: string) => {
    if (kind === "%") return "%";
    const value = left.shift();
    if (!value) return all;
    // Styles are not for a text.
    return kind === "c" ? "" : print(value, kind === "s");
  });
  return [text, ...left.map((value) => print(value, true))].join(" ");
}

/** What was sent or came, without what signs somebody in, whether it is JSON or the fields of a form. */
export function plainBody(body: string): string {
  // The parts of a form that can have files in it: the name is in one line, and the value comes after an empty one.
  const PART = /(\bname="([^"\r\n]*)"[^\r\n]*(?:\r?\n[^\r\n]+)*\r?\n\r?\n)([\s\S]*?)(?=\r?\n--|$)/g;
  const FIELD =
    /(?<!["\w.[\]-])(["\w.[\]-]+)(["']?\s*[:=]\s*)("(?:[^"\\]|\\.)*(?:"|$)|\[[^\]]*\]|(?:Bearer|Basic)\s+\S+|[^\s"&,;{}[\]]+)/g;
  return plainText(body)
    .replace(/\bBearer\s+[\w.~+/=-]+/g, "Bearer (hidden)")
    .replace(PART, (all, head: string, name: string) => (isSecret(name) ? `${head}(hidden)` : all))
    .replace(FIELD, (all, name: string, is: string) => {
      const plain = name.replaceAll('"', "");
      // In JSON that is what went wrong, and in the fields of a form what signs in.
      const isError = plain === "code" && is.includes(":");
      return isSecret(plain) && !isError ? `${name}${is}(hidden)` : all;
    });
}
export const plainHeaders = (headers: Record<string, string>): [name: string, value: string][] =>
  Object.entries(headers).map(([name, value]) => [name, isSecret(name) ? "(hidden)" : value]);
/** What a page says, where the addresses in it are without that too. */
export const plainText = (text: string): string => text.replace(/\bhttps?:\/\/[^\s"'<>()]+/g, withoutSecrets);

/** Something in the console of a page. */
export type ConsoleLine = {
  level: "log" | "info" | "warning" | "error";
  text: string;
  /** The file and the line that said it. */
  from?: string | undefined;
};
type Place = { url: string; lineNumber: number };

const LEVELS: Record<string, ConsoleLine["level"]> = {
  warning: "warning",
  error: "error",
  assert: "error",
  info: "info",
};
const fileOf = ({ url, lineNumber }: Place) =>
  url
    ? `${
        url
          .replace(/[?#].*$/, "")
          .split("/")
          .at(-1) || url
      }:${lineNumber + 1}`
    : undefined;

/** What an event of the DevTools protocol writes in the console. Undefined for one that writes nothing. */
export function lineOf(method: string, params: object): ConsoleLine | undefined {
  if (method === "Runtime.consoleAPICalled") {
    const { type, args, stackTrace } = params as {
      type: string;
      args: RemoteValue[];
      stackTrace?: { callFrames: Place[] };
    };
    if (type === "endGroup" || type === "clear") return undefined;
    const [place] = stackTrace?.callFrames ?? [];
    return { level: LEVELS[type] ?? "log", text: printAll(args), from: place && fileOf(place) };
  }
  if (method === "Runtime.exceptionThrown") {
    const { exceptionDetails: thrown } = params as {
      exceptionDetails: Place & { text: string; exception?: RemoteValue };
    };
    const what = thrown.exception ? print(thrown.exception, true) : "";
    const text = what.startsWith("Uncaught") ? what : `${thrown.text} ${what}`.trim();
    return { level: "error", text, from: fileOf(thrown) };
  }
  if (method === "Log.entryAdded") {
    const { entry } = params as { entry: { level: string; text: string; url?: string; lineNumber?: number } };
    const { level, text, url, lineNumber } = entry;
    const from = url === undefined || lineNumber === undefined ? url : fileOf({ url, lineNumber });
    return { level: LEVELS[level] ?? "log", text, from };
  }
  return undefined;
}

/**
 * The events of the DevTools protocol that who watches a page reads, here and in the app. A browser tells of far more, such
 * as of each piece that a page gets, and the line to another device has no room for them.
 */
const READ = [
  "Log.entryAdded",
  "Network.loadingFailed",
  "Network.loadingFinished",
  "Network.requestWillBeSent",
  "Network.responseReceived",
  "Page.domContentEventFired",
  "Page.downloadWillBegin",
  "Page.fileChooserOpened",
  "Page.frameNavigated",
  "Page.frameRequestedNavigation",
  "Page.frameStartedLoading",
  "Page.frameStoppedLoading",
  "Page.javascriptDialogClosed",
  "Page.javascriptDialogOpening",
  "Page.navigatedWithinDocument",
  "Page.windowOpen",
  "Runtime.bindingCalled",
  "Runtime.consoleAPICalled",
  "Runtime.exceptionThrown",
  "Runtime.executionContextDestroyed",
  "Runtime.executionContextsCleared",
] as const;
/** Those of Veynode's own browser are for who watches, all of them. */
export type ReadEvent = (typeof READ)[number] | `Veynode.${string}`;
const read = new Set<string>(READ);
export const isRead = (method: string): boolean => read.has(method) || method.startsWith("Veynode.");

/** A line of the console for an agent. `level`: also the ones that the app has of its own. */
export const writtenLine = ({
  level,
  text,
  from,
  times,
}: Omit<ConsoleLine, "level"> & { level: string; times: number }): string =>
  [
    ...[level === "log" ? "" : `${level}: `, plainBody(text)],
    ...[times > 1 ? ` (${times} times)` : "", from ? `  (${plainText(from)})` : ""],
  ].join("");
