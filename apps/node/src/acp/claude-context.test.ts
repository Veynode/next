import { expect, test } from "bun:test";

import { contextReport } from "./claude-context";

test("a report has what is in the context, and what is in each part", () => {
  const report = contextReport({
    total_tokens: 26277,
    raw_max_tokens: 400000,
    categories: [
      { id: "system_prompt", name: "System prompt", tokens: 2666, kind: "used" },
      { id: "mcp_tools", name: "MCP tools", tokens: 0, kind: "used" },
      { id: "mcp_tools_deferred", name: "MCP tools (deferred)", tokens: 100553, kind: "deferred" },
      { id: "skills", name: "Skills", tokens: 137, kind: "used" },
      { id: "autocompact_buffer", name: "Autocompact buffer", tokens: 33000, kind: "buffer" },
      { id: "free_space", name: "Free space", tokens: 340723, kind: "free" },
    ],
    mcp_tools: [{ name: "mcp__mail__send", tokens: 400 }],
    memory_files: [],
    agents: [],
    skills: [
      { name: "small", tokens: 33 },
      { name: "large", tokens: 104 },
    ],
  });
  expect(report).toMatchObject({ used: 26277, size: 400000 });
  expect(report.parts.map(({ name, kind }) => [name, kind])).toEqual([
    ["System prompt", "used"],
    ["Skills", "used"],
    ["Autocompact buffer", "buffer"],
    ["Free space", "free"],
  ]);
  expect(report.parts[1]?.items.map(({ name }) => name)).toEqual(["large", "small"]);
});
