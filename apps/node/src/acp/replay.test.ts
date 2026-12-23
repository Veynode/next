import type { SessionUpdate } from "@agentclientprotocol/sdk";
import { expect, test } from "bun:test";

import { replayed } from "./replay";

const said = (who: "user" | "agent", text: string, messageId?: string) =>
  ({
    sessionUpdate: `${who}_message_chunk`,
    content: { type: "text", text },
    ...(messageId && { messageId }),
  }) as SessionUpdate;

test("a history has a prompt for each of the person's messages, and an end for each turn", () => {
  const entries = replayed([
    { sessionUpdate: "available_commands_update", availableCommands: [] },
    said("user", "one", "a"),
    said("user", "its file", "a"),
    said("agent", "yes"),
    said("user", "two", "b"),
    said("user", "three", "c"),
    said("agent", "done"),
  ]);
  expect(entries.map(({ type }) => type).join(" ")).toBe(
    "prompt update turn_end prompt turn_end prompt update turn_end",
  );
  expect(entries[0]).toMatchObject({ content: [{ text: "one" }, { text: "its file" }] });
  expect(replayed([])).toEqual([]);
});
