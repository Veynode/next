import type { SignInPage } from "@veynode/protocol";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { isWindows } from "../programs";
import type { AgentProgram } from "./agents";
import { GoingSignIns } from "./going-sign-ins";
import { pageIn, reasonIn, signInItself } from "./own-sign-in";

test("the page and the code are read from what the makers' programs print", () => {
  const codex =
    "\n1. Open this link\n   \u001b[94mhttps://auth.example/device\u001b[0m\n\n2. Enter this one-time code\n";
  expect(pageIn(codex)).toEqual({ url: "https://auth.example/device" });
  expect(pageIn(`${codex}   \u001b[94mABCD-12345\u001b[0m\n`)).toEqual({
    url: "https://auth.example/device",
    code: "ABCD-12345",
  });
  const claude = "If the browser didn't open, visit:\nhttps://claude.example/authorize?z-fCxS9PsD-pCq";
  // The rest of the address may be on its way.
  expect(pageIn(claude)).toBeUndefined();
  expect(pageIn(`${claude}\nPaste code here if prompted > `)).toEqual({
    url: "https://claude.example/authorize?z-fCxS9PsD-pCq",
    takesCode: true,
  });
  expect(pageIn("Starting local login server on http://localhost:1455.\n")).toBeUndefined();
  expect(reasonIn("Paste code here if prompted > Couldn't log in: wrong code.\n")).toBe("Couldn't log in: wrong code.");
  expect(reasonIn("Visit:\nPaste code here if prompted > ")).toBe("");
});

test("the address to sign in at is told from others, and the code also behind its name", () => {
  const terms = "By going on you accept https://example.com/terms and\n";
  expect(pageIn(`${terms}open https://example.com/login/x \nYour code: WXYZ-6789\n`)).toEqual({
    url: "https://example.com/login/x",
    code: "WXYZ-6789",
  });
});

/** One that says `lines` and then runs `then`. `in` is there while somebody is signed in. */
function fake(lines: string, then: string) {
  const home = mkdtempSync(join(tmpdir(), "veynode-own-"));
  const cli = join(home, "fake");
  const status = `[ -f '${home}/in' ] && echo yes || { echo nobody; exit 1; }`;
  writeFileSync(cli, `#!/bin/sh\nif [ "$2" = status ]; then ${status}; exit; fi\ncd '${home}'\n${lines}\n${then}\n`, {
    mode: 0o755,
  });
  const program: AgentProgram = {
    ...{ id: "fake", name: "Fake", signIn: "", command: () => [], own: () => cli },
    signInWith: { here: "auth login", unseen: true },
    signInStatus: { args: ["auth", "status"], signedOut: /nobody/ },
  };
  const going = new GoingSignIns();
  const begin = (how = "away", attempt = "one") => {
    const { promise: page, resolve } = Promise.withResolvers<SignInPage>();
    const over = going.run("fake", how, attempt, resolve, (told) =>
      signInItself(program, true, { ...told, lookMs: 20 }),
    );
    // `rejects` would hold up the rest until it is over.
    return { page, over, why: over.catch((error: Error) => error.message) };
  };
  return { home, going, begin, end: () => (going.close(), rmSync(home, { recursive: true, force: true })) };
}
const PAGE = "echo 'https://example.com/login'";

test.skipIf(isWindows)(
  "a sign-in nobody sees takes the code, says why it failed, and gives way to the next",
  async () => {
    const lines = `echo 'https://example.com/login. Paste the code here > '; read code`;
    const { going, begin, end } = fake(
      lines,
      `[ "$code" = right ] && touch in || { echo 'That code is wrong'; exit 1; }`,
    );
    try {
      const first = begin();
      await first.page;
      const second = begin("here");
      expect(await first.why).toContain("was stopped");
      await second.page;
      going.give("fake", "wrong");
      expect(await second.why).toBe("That code is wrong");
      expect(() => going.give("fake", "right")).toThrow("is over");
      const third = begin();
      await third.page;
      going.give("fake", " right ");
      await third.over;
    } finally {
      end();
    }
  },
);

test.skipIf(isWindows)(
  "it is over once somebody is signed in, though the program never ends",
  async () => {
    const { begin, end } = fake(PAGE, "sleep 0.1; touch in; sleep 60");
    try {
      await begin().over;
    } finally {
      end();
    }
  },
  8000,
);

test.skipIf(isWindows)(
  "it is over once the program has ended, though what it started holds its output open",
  async () => {
    const { home, begin, end } = fake(PAGE, "sleep 20 & exit 0");
    try {
      writeFileSync(join(home, "in"), "");
      await begin().over;
    } finally {
      end();
    }
  },
  8000,
);

test.skipIf(isWindows)("a page it opens but does not print is found too", async () => {
  const { begin, end } = fake("open https://example.com/quiet", "sleep 60");
  try {
    const { page, why } = begin();
    expect(await page).toEqual({ url: "https://example.com/quiet" });
    end();
    expect(await why).toContain("was stopped");
  } finally {
    end();
  }
});

test.skipIf(isWindows)(
  "a page whose connection was lost goes on with the same sign-in",
  async () => {
    const { home, going, begin, end } = fake(PAGE, "sleep 60");
    try {
      const { page, over } = begin();
      await page;
      let again: SignInPage | undefined;
      const joined = going.run(
        "fake",
        "away",
        "after a reload",
        (one) => (again = one),
        () => Promise.reject(new Error("Another one")),
      );
      expect(again).toEqual({ url: "https://example.com/login" });
      writeFileSync(join(home, "in"), "");
      await Promise.all([over, joined]);
      await going.join("fake", "one", () => {});
      await going.join("fake", "after a reload", () => {});
      // That one says nothing about another, which maybe never came here.
      expect(await going.join("fake", "later", () => {}).catch((error: Error) => error.message)).toContain("is over");
    } finally {
      end();
    }
  },
  8000,
);

test.skipIf(isWindows)(
  "another account that is refused is no success, also for a page that was away then",
  async () => {
    const { home, going, begin, end } = fake(PAGE, "echo 'Refused'; exit 1");
    try {
      writeFileSync(join(home, "in"), "");
      expect(await begin().why).toBe("Refused");
      expect(await going.join("fake", "one", () => {}).catch((error: Error) => error.message)).toBe("Refused");
    } finally {
      end();
    }
  },
);
