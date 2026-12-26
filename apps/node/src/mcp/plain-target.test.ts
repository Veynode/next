import { expect, test } from "bun:test";

import { plainTarget, secretsAmong, secretsIn } from "./plain-target";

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
    // No shell runs the command of a server, so one that needs a shell has its own command in quotes.
    [`sh -c "npx db-mcp --token S3CRET --port 80" -y`, `sh -c "npx db-mcp --token (hidden) --port 80" -y`],
    [`sh -c 'cd /x && PORT=80 node a.js --api-key "S3 CRET"'`, `sh -c 'cd /x && PORT=80 node a.js --api-key (hidden)'`],
    [`sh -c "PORT=80 node a.js --token S3CRET"`, `sh -c "PORT=80 node a.js --token (hidden)"`],
    [String.raw`sh -c "node a.js --token \"S3 CRET\" -y"`, `sh -c "node a.js --token (hidden) -y"`],
    [`npx db-mcp "--token" "S3CRET" "--port" 80`, `npx db-mcp "--token" (hidden) "--port" 80`],
    [`npx x --config '{"port": 1, "apiKey": "S3CRET"}'`, `npx x --config '{"port": 1, "apiKey": (hidden)}'`],
    [`npx x --header "X-Sign: Bearer S3CRET"`, `npx x --header "X-Sign: Bearer (hidden)"`],
    ["It ended (1)\nnpx x --token S3CRET: can't start", "It ended (1)\nnpx x --token (hidden) can't start"],
    [`node "/My Files/a.js" --no-token-cache --port 80 -y`, `node "/My Files/a.js" --no-token-cache --port 80 -y`],
    [String.raw`C:\tools\new.exe --root "C:\My Files"`, String.raw`C:\tools\new.exe --root "C:\My Files"`],
  ] as const)
    expect(plainTarget(target)).toBe(told);
});

test("what signs somebody in is known by itself, and what may be in any chat is not taken for it", () => {
  const key = "sk-S3CRET-abc_0123";
  for (const target of [
    `npx db-mcp --token ${key} --port 80`,
    `npx mcp-remote https://A.example/mcp --header "Authorization: Bearer ${key}"`,
    `https://Mcp.example.com/mcp?api_key=${key}&version=2025-06-18`,
    `env DB=postgres://ann:${key}@database.example/shop node /My/Files/server.js`,
  ])
    expect(secretsIn(target)).toEqual([key]);
  expect(secretsAmong({ Authorization: `Bearer ${key}`, "X-Team": "the-red-team-of-all" })).toEqual([key]);
  expect(secretsAmong({ DB_PASSWORD: "postgres", SESSION_DIR: "/Users/ann/sessions/all" })).toEqual([]);
});
