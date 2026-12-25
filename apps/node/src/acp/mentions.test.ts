import { type BenchTab, mentionsOf, type Session, writeSelection } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { markMentions, mentionedIn, withAgentsWords } from "./mentions";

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
    { name: "Mac mini", said: "Mac mini" },
    { name: "Mac mini (ab12)", said: "Mac mini" },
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
