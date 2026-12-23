/**
 * Makes one file of the adapter of Claude Code and all it needs, but for the Claude Agent SDK, which is not ours to pass
 * on: `bun scripts/build-claude-adapter.ts <folder>`. The node gets that one from npm and says in `VEYNODE_CLAUDE_SDK`
 * where it is (apps/node/src/acp/claude-sdk.ts). `claude-sdk.json`, beside the adapter, tells the node which it wants.
 */
import { realpathSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, join, resolve } from "node:path";

import type { Published } from "../apps/node/src/acp/claude-sdk";
import lock from "../bun.lock";

const SDK = "@anthropic-ai/claude-agent-sdk";
const out = resolve(process.argv[2] ?? "");
const adapter = realpathSync(
  join(import.meta.dir, "../apps/node/node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js"),
);

const file = Bun.resolveSync(SDK, dirname(adapter));
const code = (await Bun.file(file).text()).replace(/^#!.*/, "");
const imports = new Bun.Transpiler({ loader: "js" }).scanImports(code);
if (!file.endsWith("/sdk.mjs") || imports.some(({ path }) => !isBuiltin(path)))
  throw new Error("The node keeps only sdk.mjs of the Claude Agent SDK, and that does not run alone any more");
const { version } = (await Bun.file(join(dirname(file), "package.json")).json()) as { version: string };
const [name, , , integrity = ""] = lock.packages[SDK] as string[];
if (name !== `${SDK}@${version}`) throw new Error(`The adapter has ${version} of ${SDK}, and bun.lock says ${name}`);

await Bun.build({
  entrypoints: [adapter],
  outdir: out,
  naming: "claude.js",
  target: "bun",
  minify: { whitespace: true, identifiers: true, syntax: true, keepNames: true },
  // It runs in the compiled node, which needs this to run a script. What the agent starts must not have it.
  banner: "delete process.env.BUN_BE_BUN;",
  plugins: [
    {
      name: "without the SDK",
      setup(build) {
        build.onResolve({ filter: /^@anthropic-ai\// }, ({ path }) => {
          if (path !== SDK) throw new Error(`The adapter wants ${path} too`);
          return { path, namespace: "apart" };
        });
        build.onLoad({ filter: /.*/, namespace: "apart" }, () => ({
          loader: "js",
          contents: `const file = process.env.VEYNODE_CLAUDE_SDK;
            delete process.env.VEYNODE_CLAUDE_SDK;
            module.exports = require(file);`,
        }));
      },
    },
  ],
});
const published: Published = { version, integrity };
await Bun.write(join(out, "claude-sdk.json"), JSON.stringify(published));
