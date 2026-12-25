import { RequestError } from "@agentclientprotocol/sdk";
import { expect, test } from "bun:test";
import { onceFree } from "./once-free";

test("a session that the agent before still has is opened once it is free, and any other error is told at once", async () => {
  let asked = 0;
  const open = async (): Promise<string> => {
    if (++asked < 3)
      throw new RequestError(-32603, "Internal error", { details: "thread 1 already has an active writer" });
    return "open";
  };
  expect(await onceFree(open)).toBe("open");
  expect(asked).toBe(3);

  const fails = async () => {
    asked++;
    throw new RequestError(-32603, "no such thread");
  };
  await expect(onceFree(fails)).rejects.toThrow("no such thread");
  expect(asked).toBe(4);
});
