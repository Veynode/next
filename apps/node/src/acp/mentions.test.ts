import {
  type BenchTab,
  blockOfText,
  type ContentBlock,
  mentionsOf,
  sentText,
  type Session,
  writeSelection,
} from "@veynode/protocol";
import { expect, test } from "bun:test";

import { markMentions, type Mentionable, mentionedIn, toAskIn, withAgentsWords } from "./mentions";

const tabs: BenchTab[] = [
  { id: "t1", kind: "terminal", title: "Terminal", ended: false },
  { id: "t2", kind: "terminal", title: "Terminal 2", ended: false },
  { id: "w1", kind: "web", url: "http://localhost:5173/a", title: "My\nshop" },
  { id: "w2", kind: "web", url: "http://localhost:5174/a" },
];
const chat = (id: string, title: string): Session => ({
  ...{ id, title, agent: "claude", cwd: "/work", status: "idle", createdAt: 0, updatedAt: 0 },
});
const none = { servers: [], tabs: [], desktop: false, apps: [], computers: [] };
const told = (text: string, desktop = true) =>
  mentionedIn([{ type: "text", text }], {
    servers: ["prices", "C++ (docs)"],
    tabs,
    desktop,
    apps: [],
    computers: [],
    chats: [],
  })
    .blocks.flatMap((block) => (block.type === "text" ? block.text.split("\n") : []))
    .flatMap((line) => /^- @(.*?): the/.exec(line)?.[1] ?? []);

test("the agent hears what the names after an @ are, the longest name first", () => {
  expect(told("Look at @Terminal 2, then @prices and @My shop")).toEqual(["terminal 2", "prices", "my shop"]);
  expect(told("看@prices的 @C++ (docs) @localhost:5174 @Desktop")).toEqual([
    "prices",
    "c++ (docs)",
    "localhost:5174",
    "desktop",
  ]);
  expect(told("@Desktop", false)).toEqual([]);
});

test("a path, an address and a longer name are not one of them", () => {
  expect(told("a@prices @prices/src/a.ts @prices.ts @prices-old prices")).toEqual([]);
});

test("a chat is known by its title, and only the person names one", () => {
  const chats = [
    chat("a", "Fix the\nheader"),
    chat("b", "Fix the header"),
    { ...chat("c", "Aside"), parentSessionId: "a" },
  ];
  const named = (...texts: string[]) =>
    mentionedIn(
      texts.map((text) => ({ type: "text", text })),
      { ...none, chats },
    ).chats;
  expect(named("As in @fix the header, but blue")).toEqual(["a", "b"]);
  expect(named("@Aside")).toEqual([]);
  const quoted = writeSelection({ title: "Terminal", text: "@Fix the header" });
  expect(named("Why?", quoted, "<bash-input>cat a</bash-input><bash-stdout>@Fix the header</bash-stdout>")).toEqual([]);
  // The agent chose what it asked for, whatever the person said to that.
  const declined = withAgentsWords("I do not give it: the token of @Fix the header");
  expect(mentionedIn([declined], { ...none, chats }).chats).toEqual([]);
  expect(markMentions([declined], { ...none, chats })).toEqual([declined]);
});

test("two computers that share a name are told apart by the rest of it", () => {
  const computers = [
    { id: "a", name: "Mac mini (cd34)" },
    { id: "b", name: "Mac mini (ab12)" },
  ];
  const { blocks } = mentionedIn([{ type: "text", text: "Open Notes on @mac mini (ab12)" }], {
    ...none,
    computers,
    chats: [],
  });
  const [block] = blocks;
  const text = block?.type === "text" ? block.text : "";
  expect(text).toContain('{"computer":"Mac mini (ab12)"}');
  expect(text).not.toContain("cd34");
});

test("an app is named by what it is called, unless something nearer has that name", () => {
  const apps = [
    { id: "com.apple.Terminal", name: "Terminal", runs: true },
    { id: "com.apple.Notes", name: "Notes", runs: false },
  ];
  const { blocks, mentions } = mentionedIn([{ type: "text", text: "Copy @Terminal into @Notes" }], {
    ...{ ...none, tabs, apps },
    chats: [],
  });
  expect(mentions).toEqual([
    { name: "terminal", kind: "terminal", of: "t1" },
    { name: "notes", kind: "app", of: "com.apple.Notes" },
  ]);
  expect(JSON.stringify(blocks)).not.toContain("com.apple.Terminal");
});

const app = (id: string, name: string) => ({ id, name, runs: false });
const mini = (offers?: Partial<Mentionable["computers"][number]["offers"]>): Mentionable["computers"][number] => ({
  ...{ id: "far", name: "Mini" },
  offers: offers && { apps: [], servers: [], isOld: false, ...offers },
});

test("what is on another computer is told apart from what has its name here, and is used by the names the tools take", () => {
  const offers = { apps: [app("com.apple.Notes", "Notes"), app("io.draw", "draw.io")], servers: ["prices"] };
  const known = { ...none, apps: [app("here", "Notes")], servers: ["prices"], computers: [mini(offers)], chats: [] };
  const text = "Copy @notes on Mini, @draw.io on Mini and @prices on mini into @Notes";
  const { blocks, mentions } = mentionedIn([{ type: "text", text }], known);
  expect(mentions).toEqual([
    { name: "notes on mini", kind: "app", of: "com.apple.Notes", on: "far", called: "Notes" },
    { name: "draw.io on mini", kind: "app", of: "io.draw", on: "far", called: "draw.io" },
    { name: "prices on mini", kind: "server", of: "prices", on: "far" },
    { name: "notes", kind: "app", of: "here" },
  ]);
  const [block] = blocks;
  const said = block?.type === "text" ? block.text : "";
  expect(said).toContain('{"computer":"Mini","app":"Notes"}');
  expect(said).toContain('{"computer":"Mini","server":"prices"}');
});

/** What the agent is told, a line for each name. */
const linesFor = (block: ContentBlock, known: Partial<Mentionable>) =>
  mentionedIn([block], { ...none, chats: [], ...known }).blocks.flatMap((one) =>
    one.type === "text" ? one.text.split("\n").filter((line) => line.startsWith("- ")) : [],
  );
const say = (text: string): ContentBlock => ({ type: "text", text });
const here = [app("here", "Notes"), app("fox", "Firefox")];

test("what a computer has not said is never taken for what has its name here, and is no name for a page", () => {
  for (const offers of [undefined, { isOld: true }, {}])
    for (const name of ["Notes", "prices"]) {
      const known = { apps: here, servers: ["prices"], computers: [mini(offers)] };
      const [line, ...more] = linesFor(say(`Clean up @${name} on Mini`), known);
      expect(more).toEqual([]);
      expect(line).toContain(`{"computer":"Mini","app":"${name}"}`);
      expect(line).not.toContain("on this computer");
      expect(mentionedIn([say(`@${name} on Mini`)], { ...none, chats: [], ...known }).mentions).toEqual([]);
    }
  // It may be all of the name, or its beginning and then a sentence.
  const [first, second] = linesFor(say("@Firefox Developer Edition on Mini"), { apps: here, computers: [mini()] });
  expect(first).toContain('"app":"Firefox Developer Edition"');
  expect(second).toContain("or only @firefox: the app");
  expect(linesFor(say("@Firefox and then look on Mini"), { apps: here, computers: [mini({})] })[0]).toStartWith(
    '- @firefox: the app "Firefox"',
  );
  expect(linesFor(say("Read @src/a.ts on Mini. @Ann, look on Mini. @Notes on Minim"), { computers: [mini()] })).toEqual(
    [],
  );
  expect(linesFor(say("Fix @Makefile on Mini"), { computers: [mini({})] })).toEqual([]);
  const quoted = writeSelection({ title: "Page", text: "@Notes on Mini" });
  expect(linesFor(say(quoted), { computers: [mini()] })).toEqual([]);
  const { mentions } = mentionedIn([say("In @Terminal is what I did on Mini")], {
    ...{ ...none, tabs, chats: [], computers: [mini()] },
  });
  expect(mentions).toMatchObject([{ name: "terminal", of: "t1" }]);
});

test("what was chosen on a computer is that, whatever its name is now, and who has its name", () => {
  const far = { name: "notes on mini", kind: "app", of: "r.n", on: "far", called: "Notes" } as const;
  const chosen = blockOfText({ type: "text", text: "Clean up @Notes on Mini", mentions: [far] });
  const lineWith = (computers: Mentionable["computers"], isAside = false) => {
    const lines = linesFor(chosen, { apps: here, computers, isAside });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("(here)");
    return lines[0];
  };
  const renamed = { ...mini(), name: "Attic" };
  expect(lineWith([renamed])).toContain('{"computer":"Attic","app":"Notes"}');
  const other = { ...mini({ apps: [app("x", "Notes")] }), id: "other" };
  expect(lineWith([other, { ...mini(), name: "Mini (2abc)" }])).toContain('{"computer":"Mini (2abc)","app":"Notes"}');
  expect(lineWith([])).toContain("not among the person's others");
  expect(lineWith([mini()], true)).toContain("this side chat cannot use");
  expect(toAskIn([chosen], [mini()])).toEqual([]);
  // It stays with the words when they are taken back or changed.
  const [kept] = markMentions([chosen], { ...none, chats: [], computers: [renamed] });
  expect(sentText(kept as Parameters<typeof sentText>[0]).mentions).toEqual([far]);
});

test("words alone that may name a computer that is gone are not surely what has that name here", () => {
  expect(linesFor(say("Clean up @Notes on Mini"), { apps: here })[0]).toContain("ask the person which one");
  expect(linesFor(say("Clean up @Notes"), { apps: here })[0]).not.toContain("ask the person");
});

test("a side chat hears of what is on another computer that it cannot use it", () => {
  const known = { servers: ["prices"], isAside: true };
  for (const offers of [undefined, { servers: ["prices"] }])
    expect(linesFor(say("What does @prices on Mini say?"), { ...known, computers: [mini(offers)] })).toEqual([
      expect.stringContaining("this side chat cannot use"),
    ]);
});

test("a chat that has the name of what is on another computer does not hide it", () => {
  const known = { computers: [mini({ servers: ["prices"] })], chats: [chat("c", "Prices on Mini")] };
  expect(linesFor(say("Ask @prices on Mini"), known)).toEqual([
    expect.stringContaining("the MCP server"),
    expect.stringContaining("the chat c"),
  ]);
});

test("a computer is only asked what it has for a name that is not known", () => {
  const asked = (text: string, offers?: Parameters<typeof mini>[0]) =>
    toAskIn([{ type: "text", text }], [mini(offers)]);
  expect(asked("Open @draw.io on Mini")).toEqual(["far"]);
  expect(asked("Look on Mini, @Terminal")).toEqual([]);
  const old = { apps: [app("com.apple.Notes", "Notes")], isOld: true };
  expect(asked("Open @Notes on Mini", old)).toEqual([]);
  expect(asked("Open @Notes on Mini and @Mail on Mini", old)).toEqual(["far"]);
  expect(asked("Open @Mail on Mini", { ...old, isOld: false })).toEqual([]);
  expect(toAskIn([withAgentsWords("@Mail on Mini")], [mini()])).toEqual([]);
});

test("the prompt itself notes what it names, for when that is gone", () => {
  const known = { ...none, tabs, chats: [chat("a", "Fix the header")] };
  const [first, second] = markMentions(
    [
      { type: "text", text: "As in @Fix the header, see @Terminal 2" },
      { type: "text", text: "Nothing" },
    ],
    known,
  );
  expect(mentionsOf(first!)).toEqual([
    { name: "fix the header", kind: "chat", of: "claude" },
    { name: "terminal 2", kind: "terminal", of: "t2" },
  ]);
  expect(second).toEqual({ type: "text", text: "Nothing" });
});
