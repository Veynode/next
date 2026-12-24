import { expect, test } from "bun:test";

import { plainAgent, wordsOf } from "./browser-words";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)";

test("Electron's browser says what another one of Chromium says", () => {
  const agent = plainAgent(`${MAC} Veynode/45.8.2 Chrome/156.0.8078.159 Electron/45.8.2 Safari/537.36`);
  expect(agent).toBe(`${MAC} Chrome/156.0.0.0 Safari/537.36`);
  // As `navigator.userAgentData` has it in that version.
  expect(wordsOf(agent, "darwin")).toEqual({
    "sec-ch-ua": '"Not:A-Brand";v="8", "Chromium";v="156"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"macOS"',
  });
});

test("as a phone it says that it is one", () => {
  const agent = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/156.0.0.0 Mobile Safari/537.36";
  expect(wordsOf(agent, "darwin")).toMatchObject({ "sec-ch-ua-mobile": "?1", "sec-ch-ua-platform": '"Android"' });
});
