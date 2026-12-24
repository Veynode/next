import { type CallToolResult, McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { isAbsolute } from "node:path";
import { z } from "zod";

import { type Changes, type Moved, NO_GIT, NO_REPOSITORY, type Where } from "../git";
import type { Folders } from "./folders";
import type { Repository } from "./repository";

const PAGE = "ui://git/page";
/** In one answer. A page asks for as many as it has shown when it reads them again. */
const MOST_COMMITS = 2000;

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
const tag = z.string().regex(/^[^-]/, "Not a tag's name");

/** A commit's whole name, and that of a branch in full. */
const HASH = "[\\da-f]{40}|[\\da-f]{64}";
const hash = z.string().regex(new RegExp(`^(${HASH})$`), "Not a commit's name");
const ref = z.string().regex(/^refs\/(heads|remotes)\/\S+$/, "Not a branch's name in full");
/** What a file is compared in. */
const side = z.union([
  z.enum(["uncommitted", "wholeBranch"]),
  z.templateLiteral([z.enum(["commit", "stash"]), ":", hash]),
  z.templateLiteral(["compare:", hash, "..", hash]),
]);
const line = z.number().int().min(0);
const lines = z.tuple([line, line]);
const block = z.object({ old: lines, new: lines });
const part = z.object({ path, version: z.string(), blocks: z.array(block).min(1) });
const on = z.string().nullable().optional().describe("The branch it is meant for, null for none");
const leaves = z.boolean().optional().describe("Also if commits are on no branch after it");
const stays = z.boolean().optional().describe("With its conflicts, for the person to resolve them");

/** For the page. An agent has Git itself. */
const forPage = { ui: { visibility: ["app"] } };
const answer = (text: string, told: object): CallToolResult => ({
  content: [{ type: "text", text }],
  structuredContent: { ...told },
});
const count = ({ status, hasGit }: Changes) =>
  status ? `${status.uncommitted.total} files are not committed` : hasGit === false ? NO_GIT : NO_REPOSITORY;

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
      inputSchema: z.object({ ...where, scope: side, path }),
      annotations: { readOnlyHint: true },
      _meta: forPage,
    },
    async ({ scope, path: file, ...at }) => answer(file, await (await folders.repository(at)).text(scope, file)),
  );

  server.registerTool(
    "log",
    {
      description: "The commits of a branch or of all, the newest first",
      inputSchema: z.object({
        ...where,
        ref: z.union([z.literal("HEAD"), ref]).nullable(),
        without: z.union([z.literal("HEAD"), ref, hash]).optional(),
        path: path.optional(),
        query: z.string().trim().min(1).optional(),
        skip: z.number().int().min(0),
        most: z.number().int().min(1).max(MOST_COMMITS),
      }),
      annotations: { readOnlyHint: true },
      _meta: forPage,
    },
    async ({ folder, alone, skip, most, ...of }) => {
      const log = await (await folders.repository({ folder, alone })).log(of, skip, most);
      return answer(`${log.commits.length} commits`, log);
    },
  );

  server.registerTool(
    "show",
    {
      description: "A commit, or a stash, and what it changed",
      inputSchema: z.object({ ...where, commit: hash, stash: z.boolean().optional() }),
      annotations: { readOnlyHint: true },
      _meta: forPage,
    },
    async ({ commit, stash, ...at }) => {
      const repository = await folders.repository(at);
      const detail = await (stash ? repository.stashDetail(commit) : repository.commitDetail(commit));
      return answer(detail.subject, detail);
    },
  );

  server.registerTool(
    "compare",
    {
      description: "What another branch has that the one checked out has not",
      inputSchema: z.object({ ...where, ref }),
      annotations: { readOnlyHint: true },
      _meta: forPage,
    },
    async ({ ref: other, ...at }) => {
      const compared = await (await folders.repository(at)).compare(other);
      return answer(`${compared.ahead} commits`, compared);
    },
  );

  server.registerTool(
    "blame",
    {
      description: "A file with the commit each line is from, as it is now or in a branch",
      inputSchema: z.object({ ...where, path, ref: ref.optional() }),
      annotations: { readOnlyHint: true },
      _meta: forPage,
    },
    async ({ path: file, ref: branch, ...at }) =>
      answer(file, await (await folders.repository(at)).blame(file, branch)),
  );

  server.registerTool(
    "conflict",
    {
      description: "The two versions of a file that Git could not merge",
      inputSchema: z.object({ ...where, path }),
      annotations: { readOnlyHint: true },
      _meta: forPage,
    },
    async ({ path: file, ...at }) => answer(file, await (await folders.repository(at)).conflict(file)),
  );

  /** A tool that changes something, and answers how the repository is after it. */
  const change = <Input extends z.ZodRawShape>(
    name: string,
    description: string,
    input: Input,
    work: (repository: Repository, input: z.infer<z.ZodObject<Input>>) => Promise<Moved | void>,
  ) =>
    server.registerTool(
      name,
      { description, inputSchema: z.object({ ...where, ...input }), _meta: forPage },
      async (given) => {
        const { folder, alone } = given as Where;
        let moved: Moved | undefined;
        const changes = await folders.use({ folder, alone }, async (repository) => {
          moved = (await work(repository, given as z.infer<z.ZodObject<Input>>)) ?? undefined;
        });
        return answer(count(changes), { ...changes, ...(moved && { moved }) } satisfies Changes);
      },
    );

  change(
    "commit",
    "Commits these files as they are now, and of `parts` some changes; without `paths` everything",
    {
      message: z.string().trim().min(1),
      paths: z.array(path).nullable(),
      parts: z.array(part).optional(),
      amend: hash.optional().describe("The last commit, if this takes its place"),
      on,
    },
    (repository, given) => repository.commit(given),
  );
  change(
    "stash",
    "Puts these files aside, and of `parts` some changes, and takes them back to the last commit; without `paths` everything",
    { message: z.string().trim(), paths: z.array(path).nullable(), parts: z.array(part).optional() },
    (repository, { message, paths, parts }) => repository.stash(message, paths, parts),
  );
  change(
    "unstash",
    "Brings a stash back, or does nothing if there are conflicts. `drop`: and deletes it",
    { stash: hash, drop: z.boolean() },
    (repository, { stash, drop }) => repository.unstash(stash, drop),
  );
  change("drop_stash", "Deletes a stash", { stash: hash }, (repository, { stash }) => repository.dropStash(stash));
  change(
    "push",
    "Pushes the branch, but not to one of another name. `asOwn`: to one of its own, which it follows then",
    { on, asOwn: z.boolean().optional() },
    (repository, given) => repository.push(given.on, given.asOwn),
  );
  change(
    "force_push",
    "Pushes the branch in place of what the remote has, unless that has commits that were never here",
    { on },
    (repository, given) => repository.forcePush(given.on),
  );
  change("pull", "Pulls, when nothing has to be merged", {}, (repository) => repository.pull());
  change(
    "switch",
    "Goes to a branch, or makes one, from here or `from` elsewhere",
    { branch, create: z.boolean(), from: z.union([hash, ref]).optional(), sure: leaves },
    (repository, { branch: to, create, from, sure }) => repository.switchTo(to, create, from, sure),
  );
  change(
    "switch_remote",
    "Goes to a branch of a remote, by one here that follows it",
    { branch, sure: leaves },
    (repository, { branch: to, sure }) => repository.switchToRemote(to, sure),
  );
  change("fetch", "Asks the remotes what is new", {}, (repository) => repository.fetch());
  change(
    "merge",
    "Merges a branch into this one, or does nothing if there are conflicts",
    { ref, stays, on },
    (repository, given) => repository.merge(given.ref, given.stays, given.on),
  );
  change(
    "cherry_pick",
    "Makes a commit's change here too, or does nothing if there are conflicts",
    { commit: hash, stays, on },
    (repository, given) => repository.cherryPick(given.commit, given.stays, given.on),
  );
  change(
    "revert",
    "Takes a commit back with a new one, or does nothing if there are conflicts",
    { commit: hash, stays, on },
    (repository, given) => repository.revert(given.commit, given.stays, given.on),
  );
  change(
    "rebase",
    "Makes the commits of this branch again on another one, or does nothing if there are conflicts",
    { ref, stays, on },
    async (repository, given) =>
      given.stays ? repository.rebaseByHand(given.ref, given.on) : repository.rebase(given.ref, given.on),
  );
  change(
    "go_on",
    "Goes on with a merge, a rebase or the like that waits here, or takes it back",
    { how: z.enum(["continue", "abort"]), sure: z.boolean().optional().describe("Also if other changes are lost") },
    (repository, { how, sure }) => repository.goOn(how, sure),
  );
  change(
    "resolve",
    "Ends the conflict of a file: with one side, or with ours but for these lines of theirs",
    {
      path,
      version: z.string(),
      take: z.union([z.enum(["ours", "theirs", "ourPlaces", "theirPlaces"]), z.array(block)]),
    },
    (repository, given) => repository.resolve(given.path, given.version, given.take),
  );
  change(
    "edit_commit",
    "Takes a commit out of this branch, or gives it another message, also as one with the commit before it",
    { commit: hash, how: z.enum(["drop", "reword", "squash"]), message: z.string().trim(), on },
    (repository, given) => repository.edit(given.commit, given.how, given.message, given.on),
  );
  change(
    "reset",
    "Has this branch, which ends at `from`, end at another commit or where another branch does. `keeps`: the files stay as they are",
    { from: hash, to: z.union([hash, ref]), keeps: z.boolean(), on },
    (repository, { from, to, keeps, on: seen }) => repository.reset(from, to, keeps, seen),
  );
  change(
    "delete_branch",
    "Deletes a branch on this computer whose commits are all in another",
    { branch },
    (repository, { branch: gone }) => repository.deleteBranch(gone),
  );
  change(
    "rename_branch",
    "Gives a branch on this computer another name",
    { branch, to: branch },
    (repository, { branch: from, to }) => repository.renameBranch(from, to),
  );
  change("tag", "Gives a commit a tag", { tag, commit: hash }, (repository, given) =>
    repository.tag(given.tag, given.commit),
  );
  change("delete_tag", "Deletes a tag on this computer", { tag }, (repository, given) =>
    repository.deleteTag(given.tag),
  );
  change("push_tag", "Pushes a tag", { tag }, (repository, given) => repository.pushTag(given.tag));
  change(
    "discard",
    "Takes a file back to the last commit. One that is not in it is deleted",
    { path, version: z.string().optional().describe("That of the file the person saw") },
    (repository, { path: file, version }) => repository.discard(file, version),
  );
  return server;
}
