import { type BenchTab, mentionsOf, type Session, writeSelection } from "@veynode/protocol";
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

test("another computer is named as the person calls it, and used by the name the tools take", () => {
  const computers = [
    { id: "a", name: "Mac mini", said: "Mac mini" },
    { id: "b", name: "Mac mini (ab12)", said: "Mac mini" },
  ];
  const { blocks } = mentionedIn([{ type: "text", text: "Open Notes on @mac mini" }], {
    ...none,
    computers,
    chats: [],
  });
  const [block] = blocks;
  const text = block?.type === "text" ? block.text : "";
  expect(text).toContain('{"computer":"Mac mini"}');
  expect(text).toContain('{"computer":"Mac mini (ab12)"}');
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
  ...{ id: "far", name: "Mini (ab12)", said: "Mini" },
  offers: offers && { apps: [], servers: [], isOld: false, ...offers },
});

test("what is on another computer is told apart from what has its name here, and is used by the names the tools take", () => {
  const offers = { apps: [app("com.apple.Notes", "Notes"), app("io.draw", "draw.io")], servers: ["prices"] };
  const known = { ...none, apps: [app("here", "Notes")], servers: ["prices"], computers: [mini(offers)], chats: [] };
  const text = "Copy @notes on Mini, @draw.io on Mini and @prices on mini into @Notes";
  const { blocks, mentions } = mentionedIn([{ type: "text", text }], known);
  expect(mentions).toEqual([
    { name: "notes on mini", kind: "app", of: "com.apple.Notes", on: "far" },
    { name: "draw.io on mini", kind: "app", of: "io.draw", on: "far" },
    { name: "prices on mini", kind: "server", of: "prices", on: "far" },
    { name: "notes", kind: "app", of: "here" },
  ]);
  const [block] = blocks;
  const said = block?.type === "text" ? block.text : "";
  expect(said).toContain('{"computer":"Mini (ab12)","app":"Notes"}');
  expect(said).toContain('{"computer":"Mini (ab12)","server":"prices"}');
});

test("what a computer has not said yet is still a name on it, but not a sentence that ends with that", () => {
  const named = (text: string, offers?: Parameters<typeof mini>[0]) =>
    mentionedIn([{ type: "text", text }], { ...none, tabs, computers: [mini(offers)], chats: [] }).mentions.map(
      ({ name, of }) => [name, of],
    );
  expect(named("Look at @Final Cut Pro on Mini")).toEqual([["final cut pro on mini", undefined]]);
  // Of that name is also a tab here.
  expect(named("Look at @Terminal on Mini, and @Terminal")).toEqual([
    ["terminal on mini", undefined],
    ["terminal", "t1"],
  ]);
  expect(named("In @Terminal is what I did on Mini")).toEqual([["terminal", "t1"]]);
  expect(named("Read @src/a.ts on Mini. @Ann, look on Mini. @Notes on Minim")).toEqual([]);
  expect(named("@Notes on Mini", { isOld: true })).toEqual([["notes on mini", undefined]]);
  expect(named("@Notes on Mini", {})).toEqual([]);
  const quoted = writeSelection({ title: "Page", text: "@Notes on Mini" });
  expect(named(quoted)).toEqual([]);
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
