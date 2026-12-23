import { type CallToolResult, McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { isAbsolute } from "node:path";
import { z } from "zod";

import type { Changes, Where } from "../git";
import type { Folders } from "./folders";
import type { Repository } from "./repository";

const PAGE = "ui://git/page";

const where = {
  folder: z.string().refine(isAbsolute, "Not a whole path"),
  alone: z.boolean().optional().describe("Leave a repository that starts further up alone"),
};
/** A file in a repository, from its top. */
const path = z
  .string()
  .min(1)
  .refine((one) => !one.startsWith("/") && !one.split("/").includes(".."), "Not a path in the repository");
/** Git would take one that starts with a dash for an option. */
const branch = z.string().regex(/^[^-]/, "Not a branch's name");

/** For the page. An agent has Git itself. */
const forPage = { ui: { visibility: ["app"] } };
const answer = (text: string, told: object): CallToolResult => ({
  content: [{ type: "text", text }],
  structuredContent: { ...told },
});
const count = ({ status }: Changes) =>
  status ? `${status.uncommitted.total} files are not committed` : "This folder is not in a Git repository";

/** Git's tools and its page. `read`: a file the build has put beside the program, read each time it is asked for. */
export function gitServer(folders: Folders, read: (file: string) => Promise<string>): McpServer {
  const server = new McpServer({ name: "git", title: "Git", version: "0.0.0" });

  server.registerResource("Git", PAGE, { mimeType: "text/html;profile=mcp-app" }, async () => ({
    contents: [
      {
        uri: PAGE,
        mimeType: "text/html;profile=mcp-app",
        text: await read("page.html"),
        _meta: { ui: { permissions: { clipboardWrite: {} } } },
      },
    ],
  }));

  // What colours the page's diffs, one language at a time.
  server.registerResource(
    "Language",
    new ResourceTemplate("ui://git/language/{name}", { list: undefined }),
    {},
    async (uri, { name }) => {
      if (!/^\w+$/.test(String(name))) throw new Error("Not a language");
      return {
        contents: [{ uri: uri.href, mimeType: "application/json", text: await read(`languages/${String(name)}.json`) }],
      };
    },
  );

  server.registerTool(
    "changes",
    {
      title: "Git",
      description: "How a folder's repository is. With `known`, the state one has, it waits for another.",
      inputSchema: z.object({ ...where, known: z.string().optional() }),
      annotations: { readOnlyHint: true },
      _meta: { ui: { ...forPage.ui, resourceUri: PAGE } },
    },
    async ({ known, ...at }) => {
      const changes = await folders.changes(at, known);
      return answer(count(changes), changes);
    },
  );

  server.registerTool(
    "text",
    {
      description: "A changed file, before and after",
      inputSchema: z.object({ ...where, scope: z.enum(["uncommitted", "wholeBranch"]), path }),
      annotations: { readOnlyHint: true },
      _meta: forPage,
    },
    async ({ scope, path: file, ...at }) => answer(file, await folders.text(at, scope, file)),
  );

  /** A tool that changes something, and answers how the repository is after it. */
  const change = <Input extends z.ZodRawShape>(
    name: string,
    description: string,
    input: Input,
    work: (repository: Repository, input: z.infer<z.ZodObject<Input>>) => Promise<unknown>,
  ) =>
    server.registerTool(
      name,
      { description, inputSchema: z.object({ ...where, ...input }), _meta: forPage },
      async (given) => {
        const { folder, alone } = given as Where;
        const changes = await folders.use({ folder, alone }, (repository) =>
          work(repository, given as z.infer<z.ZodObject<Input>>),
        );
        return answer(count(changes), changes);
      },
    );

  change(
    "commit",
    "Commits these files as they are now; without `paths` everything",
    { message: z.string().trim().min(1), paths: z.array(path).min(1).nullable() },
    (repository, { message, paths }) => repository.commit(message, paths),
  );
  change("push", "Pushes the branch", {}, (repository) => repository.push());
  change("pull", "Pulls, when nothing has to be merged", {}, (repository) => repository.pull());
  change(
    "switch",
    "Goes to a branch, or makes one from here",
    { branch, create: z.boolean() },
    (repository, { branch: to, create }) => repository.switchTo(to, create),
  );
  change(
    "discard",
    "Takes a file back to the last commit. One that is not in it is deleted",
    { path },
    (repository, { path: file }) => repository.discard(file),
  );
  return server;
}
