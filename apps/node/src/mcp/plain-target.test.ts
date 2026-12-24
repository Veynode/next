import { expect, test } from "bun:test";

import { plainTarget } from "./plain-target";

test("a server's command and address are told without what signs somebody in", () => {
  for (const [target, told] of [
    [
      "https://ann:pw@mcp.example.com/mcp?api_key=S3CRET&v=2",
      "https://hidden:hidden@mcp.example.com/mcp?api_key=hidden&v=2",
    ],
    ["npx db-mcp --token S3CRET --port 80", "npx db-mcp --token (hidden) --port 80"],
    ["npx db-mcp --api-key='S3 CRET' --key S3CRET", "npx db-mcp --api-key=(hidden) --key (hidden)"],
    [
      `npx mcp-remote https://a.example/mcp?token=S3CRET --header "Authorization: Bearer S3CRET"`,
      `npx mcp-remote https://a.example/mcp?token=hidden --header "Authorization: (hidden)"`,
    ],
    [`npx mcp-remote x --header="X-Api-Key: token S3CRET"`, `npx mcp-remote x --header="X-Api-Key: (hidden)"`],
    [
      "env DB=postgres://ann:S3CRET@db.example/shop node a.js",
      "env DB=postgres://hidden:hidden@db.example/shop node a.js",
    ],
    [`npx x --config '{"apiKey":"S3CRET","port":1}'`, `npx x --config '{"apiKey":(hidden),"port":1}'`],
    ["It ended (1)\nnpx x --token S3CRET: can't start", "It ended (1)\nnpx x --token (hidden) can't start"],
    [`node "/My Files/a.js" --no-token-cache --port 80 -y`, `node "/My Files/a.js" --no-token-cache --port 80 -y`],
    [String.raw`C:\tools\new.exe --root "C:\My Files"`, String.raw`C:\tools\new.exe --root "C:\My Files"`],
  ] as const)
    expect(plainTarget(target)).toBe(told);
});
